from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

import jwt
from argon2 import PasswordHasher, Type
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from database import session, settings, signing_key
from models import User

DB = Annotated[Session, Depends(session)]
passwords = PasswordHasher(type=Type.ID, memory_cost=19456, time_cost=2, parallelism=1)
ISSUER = "twiggy-genie"
AUDIENCE = "twiggy-commerce"


def issue(user: User, *, mcp_version: int | None = None) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"sub": str(user.id), "iss": ISSUER, "aud": AUDIENCE, "iat": now,
         "exp": now + timedelta(minutes=settings.jwt_ttl_minutes),
         **({"mcp_version": mcp_version} if mcp_version is not None else {})},
        signing_key(), algorithm=settings.jwt_algorithm,
    )


def unauthorized():
    return HTTPException(401, "Invalid or expired credentials", headers={"WWW-Authenticate": "Bearer"})


def resolve_user(db: Session, token: str, *, mcp=False) -> User:
    try:
        claims = jwt.decode(
            token, signing_key(), algorithms=[settings.jwt_algorithm],
            audience=AUDIENCE, issuer=ISSUER,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
        user_id = UUID(claims["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError, OverflowError):
        raise unauthorized() from None
    user = db.get(User, user_id)
    if user is None:
        raise unauthorized()
    if "mcp_version" in claims and (not mcp or claims["mcp_version"] != user.profile.version):
        raise unauthorized()
    return user


def bearer_token(
    bearer: Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))],
) -> str:
    if not bearer:
        raise unauthorized()
    return bearer.credentials


def current_user(token: Annotated[str, Depends(bearer_token)], db: DB) -> User:
    return resolve_user(db, token)


Principal = Annotated[User, Depends(current_user)]
