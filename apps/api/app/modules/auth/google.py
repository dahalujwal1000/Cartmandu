"""Checking a Google ID token (ADR 0012). The browser gets the token from Google Identity
Services; the API checks Google's RS256 signature against Google's published keys, the audience
(our client ID), the issuer, the expiry and that Google has verified the email."""

from dataclasses import dataclass
from typing import Any

import jwt
from jwt import PyJWKClient, PyJWKClientConnectionError, PyJWKClientError

from app.core.errors import DomainError

GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"]
LEEWAY_SECONDS = 30  # clock difference between Google and this server

# Google rotates its keys every few days; PyJWKClient caches them and refetches an unknown kid.
_keys = PyJWKClient(GOOGLE_CERTS_URL, cache_keys=True, lifespan=3600, timeout=5)


class GoogleNotConfiguredError(DomainError):
    status_code = 503
    code = "google_not_configured"
    title = "Sign in with Google is not set up on this server"


class GoogleTokenInvalidError(DomainError):
    status_code = 401
    code = "google_token_invalid"
    title = "Google sign-in could not be confirmed. Try again."


class GoogleEmailUnverifiedError(DomainError):
    status_code = 401
    code = "google_email_unverified"
    title = "Your Google account's email is not verified"


class GoogleUnavailableError(DomainError):
    status_code = 503
    code = "google_unavailable"
    title = "Google could not be reached. Try again in a moment."


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    name: str | None


def signing_key(token: str) -> Any:
    """Google's public key for this token (tests replace this function)."""
    return _keys.get_signing_key_from_jwt(token).key


def verify(credential: str, client_id: str) -> GoogleIdentity:
    if not client_id:
        raise GoogleNotConfiguredError()
    try:
        key = signing_key(credential)
    except PyJWKClientConnectionError as exc:
        raise GoogleUnavailableError() from exc
    except PyJWKClientError as exc:  # no Google key with this token's key id: not from Google
        raise GoogleTokenInvalidError() from exc
    except jwt.InvalidTokenError as exc:  # not a JWT at all
        raise GoogleTokenInvalidError() from exc
    try:
        claims = jwt.decode(
            credential,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=GOOGLE_ISSUERS,
            leeway=LEEWAY_SECONDS,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.InvalidTokenError as exc:
        raise GoogleTokenInvalidError() from exc
    email = claims.get("email")
    if not isinstance(email, str) or not email:
        raise GoogleTokenInvalidError()
    if claims.get("email_verified") is not True:
        raise GoogleEmailUnverifiedError()
    name = claims.get("name")
    return GoogleIdentity(
        sub=str(claims["sub"]), email=email, name=name if isinstance(name, str) else None
    )
