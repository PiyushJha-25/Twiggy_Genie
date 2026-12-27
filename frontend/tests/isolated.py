"""Local browser fixture. Development DB and model transports are never used."""
from pathlib import Path
import sys
import socket
import secrets
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from sqlalchemy.orm import Session
import uvicorn

from database import session, settings
from main import app
import nvidia
from pydantic import SecretStr
from tempfile import TemporaryDirectory
from sqlalchemy import create_engine, event
from models import Base
from seed import seed
from contextlib import ExitStack
from unittest.mock import patch


async def deterministic(context, **kwargs):
    msg = context["message"].casefold()
    if "preview" in msg:
        return nvidia.Plan(intent="preview_order")
    if "cancel" in msg:
        return nvidia.Plan(intent="cancel_order")
    if "add" in msg:
        return nvidia.Plan(intent="add_to_cart", choice=1)
    if "track" in msg:
        return nvidia.Plan(intent="track_order")
    if "unclear" in msg:
        return nvidia.Plan(intent="clarify", question="dish")
    return nvidia.Plan(intent="search_restaurants",sort="price",max_price_paise=30000,hinglish=True)


if __name__ == "__main__":
    (Path(__file__).resolve().parents[1]/"test-results").mkdir(exist_ok=True)
    with ExitStack() as stack:
        sock=stack.enter_context(socket.socket())
        sock.bind(("127.0.0.1", 18010))
        folder=stack.enter_context(TemporaryDirectory(dir=Path(__file__).resolve().parents[1]/"test-results"))
        engine=create_engine("sqlite:///"+str(Path(folder)/"isolated.db"),hide_parameters=True)
        stack.callback(engine.dispose)
        @event.listens_for(engine,"connect")
        def keys(db, _):
            db.execute("PRAGMA foreign_keys=ON")
        Base.metadata.create_all(engine)
        with engine.begin() as con:
            seed(con)
        def isolated():
            with Session(engine,expire_on_commit=False) as db:
                yield db
        app.dependency_overrides[session]=isolated
        stack.enter_context(patch.object(settings, "jwt_secret", SecretStr(secrets.token_urlsafe(50))))
        stack.enter_context(patch.object(settings,"order_stage_seconds",(60,120,90,60)))
        stack.enter_context(patch("nvidia.plan",side_effect=deterministic))
        stack.enter_context(patch("main.engine",return_value=engine))
        @app.middleware("http")
        async def mark(request, call_next):
            res=await call_next(request)
            res.headers["X-Genie-Mode"]="isolated"
            return res
        server=uvicorn.Server(uvicorn.Config(app,access_log=False, log_level="warning",ws="none"))
        server.run(sockets=[sock])
