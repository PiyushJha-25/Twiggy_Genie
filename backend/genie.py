"""Bounded conversation state and one-shot approval handling for authenticated POST SSE."""
import asyncio
from contextlib import suppress
import json
import secrets
import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import Field, ValidationError, model_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from commerce.contracts import Input, Search
from genie_flow import Turn, redact
from genie_tools import connect, Tools, Refusal
from identity import DB, Principal, bearer_token
from models import Conversation, Profile, User
from nvidia import PlannerError

router = APIRouter(prefix="/api/genie", tags=["Genie"])


class Message(Input):
    revision: int = Field(ge=0, strict=True)
    message: str | None = Field(None, min_length=1, max_length=1000)
    decision: Literal["approve", "decline"] | None = None
    nonce: str | None = Field(None, pattern=r"^[a-zA-Z0-9_-]{32}$")

    @model_validator(mode="after")
    def exclusive(self):
        if self.message is not None:
            if self.decision or self.nonce or not self.message.strip():
                raise ValueError("Send only a message")
        elif not self.decision or not self.nonce:
            raise ValueError("Send a decision with its review reference")
        return self


def snapshot(thread):
    if not thread:
        return dict(revision=0, history=[], confirmation=None, busy=False, filters={})
    review = thread.pending
    return dict(revision=thread.revision, history=thread.history, busy=thread.busy_until > time.time(),
                filters={key: value for key, value in thread.memory.get("filters", {}).items()
                         if key in Search.model_fields},
                confirmation={k: v for k, v in review.items() if k not in ("arguments", "name")}
                if review and review["deadline"] > time.time() else None)


@router.get("/history")
def history(user: Principal, db: DB, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    return snapshot(db.get(Conversation, user.id))


class ThreadStart(Input):
    revision: int = Field(ge=0, strict=True)


@router.post("/new")
def new_thread(body: ThreadStart, user: Principal, db: DB):
    db.scalar(select(User.id).filter_by(id=user.id).with_for_update())
    row = db.get(Conversation, user.id)
    if (row.revision if row else 0) != body.revision or row and (
            row.busy_until > time.time() or row.pending and row.pending["deadline"] > time.time()):
        raise HTTPException(409, "Finish the current review or refresh the conversation.")
    if row and row.history and not row.history[-1].get("boundary"):
        row.pending = None
        row.history = row.history[-39:] + [{"boundary": True, "message": "", "events": [], "text": ""}]
        row.memory = {key: value for key, value in row.memory.items() if key in ("filters", "order", "hinglish")}
        row.revision += 1
        db.flush()
    result = snapshot(row)
    db.commit()
    return result


def claim(user, db, body):
    # Lock only during admission. Never hold a pooled connection across model inference.
    owner = user.id
    db.scalar(select(User.id).filter_by(id=owner).with_for_update())
    row = db.get(Conversation, owner)
    if row is None:
        row = Conversation(user_id=owner, history=[], memory={}, revision=0, busy_until=0)
        db.add(row)
    if row.revision != body.revision or row.busy_until > time.time():
        raise HTTPException(409, "Refresh conversation before continuing.")
    pending = row.pending
    if body.decision and (not pending or pending["deadline"] <= time.time()
                          or not secrets.compare_digest(body.nonce, pending["nonce"])):
        raise HTTPException(409, "Approval is expired or stale. Review again.")
    row.revision += 1
    row.pending = None
    row.busy_until = int(time.time()) + 100
    memory = dict(row.memory)
    profile = db.get(Profile, owner)
    memory["_profile_language"] = profile.language if profile else "en"
    data = db.get_bind(), owner, row.revision, memory, row.history, pending
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Refresh conversation.") from None
    finally:
        db.close()
    return data


def finish(bind, owner, revision, history, memory, pending):
    with Session(bind, join_transaction_mode="create_savepoint") as db, db.begin():
        saved = db.execute(update(Conversation).filter_by(user_id=owner, revision=revision)
                           .values(history=history[-40:], memory=memory, pending=pending, busy_until=0))
        if saved.rowcount != 1:
            raise RuntimeError("Lease expired")


async def events(app, token, body, state):
    bind, owner, revision, memory, history, pending = state
    queue = asyncio.Queue()
    record = {"message": redact(body.message) if body.message else body.decision,
              "revision": revision, "events": []}

    def emit(event, **data):
        if event == "text_delta":
            record["text"] = record.get("text", "") + data["text"]
        if event not in ("planning", "text_delta", "confirmation", "done"):
            record["events"].append({"event": event, "data": data})
        queue.put_nowait((event, data))

    async def run():
        flow = None
        error = None
        response = ""
        try:
            if body.decision == "decline":
                response = "Declined. / Approval mana kar diya."
            else:
                async with asyncio.timeout(85):
                    async with connect(app, token) as client:
                        start = max((i + 1 for i, row in enumerate(history) if row.get("boundary")), default=0)
                        flow = Turn(Tools(client, emit), emit, memory, history[start:])
                        try:
                            if body.decision:
                                response = await flow.approve(pending)
                            else:
                                response = await flow.respond(record["message"])
                        except Refusal as exc:
                            error = exc.code
                        except PlannerError as exc:
                            error = str(exc)
                            emit("plan_error", reason=exc.reason, fields=exc.fields)
                        except (ValidationError, ValueError):
                            error = "INVALID_ARGUMENTS"
        except Exception:
            error = "TURN_INTERRUPTED"
        if error:
            emit("error", code=error, refresh=True)
            response = "Please refresh and review before continuing. / Pehle details check karein."
        prefix = record.get("text", "")
        record["text"] = prefix + response
        try:
            await asyncio.to_thread(finish, bind, owner, revision, history + [record], memory,
                                    flow.pending if flow and not error else None)
            emit("text_delta", text=response)
            emit("done", revision=revision, ok=not error)
        except Exception:
            emit("error", code="HISTORY_UNAVAILABLE", refresh=True)
            emit("done", revision=revision, ok=False)

    worker = asyncio.create_task(run())
    try:
        while True:
            try:
                event, data = await asyncio.wait_for(queue.get(), timeout=10)
            except TimeoutError:
                yield ": heartbeat\n\n"
                continue
            yield f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
            if event == "done":
                break
    finally:
        worker.cancel()
        with suppress(asyncio.CancelledError):
            await worker


@router.post("/stream")
def stream(request: Request, body: Message, user: Principal, db: DB,
           token: Annotated[str, Depends(bearer_token)]):
    state = claim(user, db, body)
    return StreamingResponse(events(request.app, token, body, state), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"})
