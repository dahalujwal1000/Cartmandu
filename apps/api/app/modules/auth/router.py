from fastapi import APIRouter, Depends, Request, Response, status

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.errors import NotAuthenticatedError
from app.core.rate_limit import RateLimiter
from app.modules.auth import service as auth_service
from app.modules.auth.cookies import (
    CSRF_COOKIE,
    REFRESH_COOKIE,
    clear_session_cookies,
    set_session_cookies,
)
from app.modules.auth.dependencies import CurrentUser, verify_csrf
from app.modules.auth.schemas import LoginRequest, RegisterRequest
from app.modules.users.schemas import UserResponse

router = APIRouter(prefix="/auth", tags=["auth"])

login_limiter = RateLimiter("login", limit=10, window_seconds=60)
register_limiter = RateLimiter("register", limit=5, window_seconds=600)
refresh_limiter = RateLimiter("refresh", limit=30, window_seconds=60)


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(register_limiter.dependency())],
    summary="Create a buyer or seller account and sign in",
)
def register(payload: RegisterRequest, response: Response, session: DbSession) -> UserResponse:
    settings = get_settings()
    user, tokens = auth_service.register(session, payload, settings)
    set_session_cookies(response, tokens, settings)
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    dependencies=[Depends(login_limiter.dependency())],
    summary="Sign in with email and password",
)
def login(payload: LoginRequest, response: Response, session: DbSession) -> UserResponse:
    settings = get_settings()
    user, tokens = auth_service.authenticate(
        session, str(payload.email), payload.password, settings
    )
    set_session_cookies(response, tokens, settings)
    return UserResponse.model_validate(user)


@router.post(
    "/refresh",
    dependencies=[Depends(refresh_limiter.dependency())],
    summary="Issue new session cookies from the refresh cookie",
)
def refresh(request: Request, response: Response, session: DbSession) -> UserResponse:
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise NotAuthenticatedError()
    verify_csrf(request)
    settings = get_settings()
    user, tokens = auth_service.refresh(session, token, settings)
    set_session_cookies(response, tokens, settings)
    return UserResponse.model_validate(user)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Clear session cookies",
)
def logout(request: Request, response: Response) -> None:
    # Only enforce CSRF when there is a session to protect; a stale tab can always sign out.
    if request.cookies.get(CSRF_COOKIE):
        verify_csrf(request)
    clear_session_cookies(response, get_settings())


@router.get("/me", summary="The signed-in user")
def me(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)
