"""How a session travels: in cookies for the website, in headers for the Android app (ADR 0051).

Every request is one or the other. The app marks its requests with `X-Session: header`; cookies
then count for nothing, and the answer sets none. So a script that got into the website can send
the mark, but only loses the session with it: a session that came in a cookie is never answered
in a header. Another website cannot send the mark at all, because CORS refuses it, which is why
these requests need no CSRF token.
"""

from fastapi import Request, Response

from app.core.config import Settings, get_settings
from app.core.security import tokens_match
from app.modules.auth.cookies import (
    ACCESS_COOKIE,
    CART_COOKIE,
    CSRF_COOKIE,
    CSRF_HEADER,
    REFRESH_COOKIE,
    clear_cart_cookie,
    clear_session_cookies,
    set_cart_cookie,
    set_session_cookies,
)
from app.modules.auth.service import SessionTokens

MARK_HEADER = "X-Session"
MARK = "header"
ACCESS_HEADER = "X-Access-Token"
REFRESH_HEADER = "X-Refresh-Token"
CART_HEADER = "X-Cart-Token"  # both ways; an empty answer tells the app to forget its guest cart


def from_app(request: Request) -> bool:
    return request.headers.get(MARK_HEADER) == MARK


def session_settings(request: Request) -> Settings:
    """The settings for a session that starts or goes on with this request: the app's lasts longer,
    because a phone belongs to one person and is locked."""
    settings = get_settings()
    if not from_app(request):
        return settings
    return settings.model_copy(update={"refresh_token_days": settings.app_refresh_token_days})


def _bearer(request: Request) -> str | None:
    kind, _, token = request.headers.get("Authorization", "").partition(" ")
    return token.strip() or None if kind.lower() == "bearer" else None


def access_token(request: Request) -> str | None:
    return _bearer(request) if from_app(request) else request.cookies.get(ACCESS_COOKIE)


def refresh_token(request: Request) -> str | None:
    return _bearer(request) if from_app(request) else request.cookies.get(REFRESH_COOKIE)


def has_csrf_problem(request: Request) -> bool:
    if from_app(request):
        return False
    return not tokens_match(request.cookies.get(CSRF_COOKIE), request.headers.get(CSRF_HEADER))


def send_session(request: Request, response: Response, tokens: SessionTokens) -> None:
    if from_app(request):
        response.headers[ACCESS_HEADER] = tokens.access_token
        response.headers[REFRESH_HEADER] = tokens.refresh_token
    else:
        set_session_cookies(response, tokens, get_settings())


def end_session(request: Request, response: Response) -> None:
    if not from_app(request):  # the app forgets its tokens by itself
        clear_session_cookies(response, get_settings())


def cart_token(request: Request) -> str | None:
    if from_app(request):
        return request.headers.get(CART_HEADER) or None
    return request.cookies.get(CART_COOKIE)


def send_cart_token(request: Request, response: Response, token: str) -> None:
    if from_app(request):
        response.headers[CART_HEADER] = token
    else:
        set_cart_cookie(response, token, get_settings())


def forget_cart_token(request: Request, response: Response) -> None:
    if from_app(request):
        response.headers[CART_HEADER] = ""
    else:
        clear_cart_cookie(response, get_settings())
