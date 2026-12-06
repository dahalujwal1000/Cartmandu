"""Session cookie names and helpers (HTTP layer only)."""

from fastapi import Response

from app.core.config import Settings
from app.modules.auth.service import SessionTokens

ACCESS_COOKIE = "tcn_access"
REFRESH_COOKIE = "tcn_refresh"
CSRF_COOKIE = "tcn_csrf"
CSRF_HEADER = "X-CSRF-Token"
REFRESH_PATH = "/api/v1/auth"  # the refresh token is only sent to auth endpoints


def set_session_cookies(response: Response, tokens: SessionTokens, settings: Settings) -> None:
    access_age = settings.access_token_minutes * 60
    refresh_age = settings.refresh_token_days * 24 * 3600
    response.set_cookie(
        ACCESS_COOKIE,
        tokens.access_token,
        max_age=access_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        tokens.refresh_token,
        max_age=refresh_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path=REFRESH_PATH,
    )
    # Readable by JavaScript on purpose: the client echoes it in the X-CSRF-Token header
    # (double-submit pattern). It grants nothing on its own.
    response.set_cookie(
        CSRF_COOKIE,
        tokens.csrf_token,
        max_age=refresh_age,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookies(response: Response, settings: Settings) -> None:
    for name, path in ((ACCESS_COOKIE, "/"), (REFRESH_COOKIE, REFRESH_PATH), (CSRF_COOKIE, "/")):
        response.delete_cookie(
            name,
            path=path,
            secure=settings.cookie_secure,
            httponly=name != CSRF_COOKIE,
            samesite="lax",
        )
