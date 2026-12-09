"""Password hashing, JWT creation and verification, CSRF tokens. No HTTP or database code here."""

import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

JWT_ALGORITHM = "HS256"
TokenType = Literal["access", "refresh"]

_hasher = PasswordHasher()  # Argon2id with the library's recommended parameters
# Verifying against a dummy hash when the user does not exist keeps login timing uniform,
# so response time does not reveal which emails are registered.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return password_hash is not None


def password_needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


class InvalidTokenError(Exception):
    """The token is missing claims, expired, tampered with, or of the wrong type."""


@dataclass(frozen=True)
class TokenClaims:
    user_id: uuid.UUID
    role: str
    token_version: int
    token_type: TokenType
    session_id: uuid.UUID  # the AuthSession the token belongs to (ADR 0021)
    remember: bool = True  # "Keep me logged in": False means browser-session cookies only


def create_token(
    *,
    user_id: uuid.UUID,
    role: str,
    token_version: int,
    token_type: TokenType,
    session_id: uuid.UUID,
    secret: str,
    lifetime: timedelta,
    now: datetime | None = None,
    remember: bool = True,
) -> str:
    issued_at = now or datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "role": role,
        "ver": token_version,
        "typ": token_type,
        "sid": str(session_id),
        "iat": issued_at,
        "exp": issued_at + lifetime,
        "jti": secrets.token_hex(8),
        "rem": remember,
    }
    return jwt.encode(payload, secret, algorithm=JWT_ALGORITHM)


def decode_token(token: str, *, secret: str, expected_type: TokenType) -> TokenClaims:
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "exp", "iat", "typ", "ver", "role", "sid"]},
        )
        user_id = uuid.UUID(str(payload["sub"]))
        session_id = uuid.UUID(str(payload["sid"]))
    except (jwt.PyJWTError, ValueError) as exc:
        raise InvalidTokenError(str(exc)) from exc

    if payload["typ"] != expected_type:
        raise InvalidTokenError(f"expected a {expected_type} token")
    if not isinstance(payload["ver"], int) or not isinstance(payload["role"], str):
        raise InvalidTokenError("malformed claims")
    return TokenClaims(
        user_id=user_id,
        role=payload["role"],
        token_version=payload["ver"],
        token_type=expected_type,
        session_id=session_id,
        remember=payload.get("rem", True) is not False,
    )


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def tokens_match(a: str | None, b: str | None) -> bool:
    """Constant-time comparison that treats missing values as a mismatch."""
    return bool(a) and bool(b) and secrets.compare_digest(str(a), str(b))
