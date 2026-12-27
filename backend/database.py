from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT / ".env", env_file_encoding="utf-8-sig",
        extra="ignore", hide_input_in_errors=True
    )
    database_url: SecretStr | None = None
    direct_database_url: SecretStr | None = None
    jwt_secret: SecretStr = SecretStr("")
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_ttl_minutes: int = Field(default=60, ge=1, le=1440)
    order_stage_seconds: tuple[
        Annotated[int, Field(ge=1, le=86400)], Annotated[int, Field(ge=1, le=86400)],
        Annotated[int, Field(ge=1, le=86400)], Annotated[int, Field(ge=1, le=86400)]
    ] = (30, 60, 180, 120)
    allowed_origins: str = "http://localhost:3000"
    mcp_allowed_hosts: str = "127.0.0.1:8010,localhost:8010"
    nvidia_api_key: SecretStr = SecretStr("")
    nvidia_model: str = "nvidia/nemotron-3.5-super-vl-120b-a12b"
    nvidia_fallback_model: str = ""
    nvidia_enable_fallback: bool = False
    nvidia_timeout_seconds: int = Field(25, ge=3, le=35)


try:
    settings = Settings()
except Exception:
    raise SystemExit("Invalid server configuration. Check the root environment.") from None


class ConfigurationError(RuntimeError):
    """Safe configuration failure for the HTTP boundary."""


def signing_key():
    value = settings.jwt_secret.get_secret_value()
    if len(value.encode()) < 32 or len(set(value)) < 10:
        raise ConfigurationError("Configure a random JWT_SECRET in the root environment")
    return value


def build_engine(migrations=False):
    source = settings.database_url
    if migrations and settings.direct_database_url and settings.direct_database_url.get_secret_value():
        source = settings.direct_database_url
    if not source:
        raise ConfigurationError("Configure DATABASE_URL")
    try:
        url = make_url(source.get_secret_value())
    except Exception:
        raise ConfigurationError("Invalid database configuration") from None
    if url.get_backend_name() not in {"postgres", "postgresql"} or not url.host:
        raise ConfigurationError("PostgreSQL configuration required")
    url = url.set(drivername="postgresql+psycopg")
    pool = dict(poolclass=NullPool) if migrations else dict(
        pool_size=2, max_overflow=1, pool_timeout=5, pool_recycle=300, pool_pre_ping=True
    )
    return create_engine(
        url, hide_parameters=True,
        connect_args={"connect_timeout": 8, "prepare_threshold": None,
                      "sslmode": url.query.get("sslmode", "require")},
        **pool,
    )


@lru_cache(maxsize=1)
def engine():
    return build_engine()


def session():
    with Session(engine(), expire_on_commit=False) as db:
        yield db
