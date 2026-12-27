import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from accounts import router
from commerce.routes import CommerceError, handle_error, router as commerce_router
from commerce.squad_routes import router as squad_router
from database import ConfigurationError, engine, settings
import mcp_api
import genie
import feedback

app = FastAPI(title="Twiggy Genie", lifespan=mcp_api.lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[s.strip() for s in settings.allowed_origins.split(",") if s.strip() and s.strip() != "*"],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "MCP-Protocol-Version", "Mcp-Session-Id", "Last-Event-ID"],
)
app.include_router(router)
app.include_router(commerce_router)
app.include_router(squad_router)
app.include_router(genie.router)
app.include_router(feedback.router)
app.add_api_route("/mcp", mcp_api.endpoint, methods=["GET", "POST", "DELETE"], include_in_schema=False)
app.add_exception_handler(CommerceError, handle_error)


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc: RequestValidationError):
    # Default validation errors can echo passwords or sensitive profile fields.
    fields = [str(error["loc"][1]) for error in exc.errors()
              if len(error["loc"]) > 1 and error["type"] != "extra_forbidden"]
    return JSONResponse(status_code=422, content={"code": "INVALID_INPUT", "detail": "Invalid request",
                                                 "message": "Check the supplied fields.", "fields": fields})


@app.exception_handler(SQLAlchemyError)
@app.exception_handler(ImportError)
@app.exception_handler(ConfigurationError)
async def unavailable(request: Request, exc: Exception):
    return JSONResponse(status_code=503, content={"detail": "Service unavailable"})


class Health(BaseModel):
    status: str


@app.get("/api/health")
@app.get("/health")
def health() -> Health:
    return Health(status="ok")


@app.get("/api/health/db")
def database_health():
    try:
        # A bound test connection already owns the transaction and its schema.
        with Session(engine(), join_transaction_mode="create_savepoint") as db:
            if db.execute(text("SELECT 1")).scalar_one() != 1:
                raise RuntimeError("Unexpected probe result")
    except Exception as exc:
        # Driver messages can contain connection details. Log the category only.
        logging.getLogger(__name__).warning("Database probe failed (%s)", type(exc).__name__)
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return Health(status="ok")
