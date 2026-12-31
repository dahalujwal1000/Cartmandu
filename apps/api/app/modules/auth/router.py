import math
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.errors import NotAuthenticatedError, TooManyRequestsError
from app.core.rate_limit import RateLimiter
from app.modules.auth import google, transport
from app.modules.auth import service as auth_service
from app.modules.auth.cookies import CSRF_COOKIE
from app.modules.auth.dependencies import (
    CurrentUser,
    limit_per_user,
    require_roles,
    verify_csrf,
)
from app.modules.auth.schemas import (
    GoogleConfig,
    GoogleSignInRequest,
    LoginCodeRequest,
    LoginCodeSent,
    LoginCodeVerify,
    LoginRequest,
    PasswordForgotRequest,
    PasswordResetRequest,
    RecoveryCodesOut,
    RegisterRequest,
    TwoFactorCode,
    TwoFactorDisable,
    TwoFactorSetupOut,
    TwoFactorStatus,
)
from app.modules.users.schemas import GoogleSignInResponse, PhoneSignInResponse, UserResponse
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/auth", tags=["auth"])

# Per client address, a flood guard: behind a proxy many people can share one address (ADR 0021).
login_limiter = RateLimiter("login", limit=30, window_seconds=60)
# Per account, the guard against guessing a password: wrong passwords for one email, from any
# address. While it is full, even the right password waits, so guessing gains nothing.
account_limiter = RateLimiter("login-account", limit=10, window_seconds=900)
register_limiter = RateLimiter("register", limit=5, window_seconds=600)
refresh_limiter = RateLimiter("refresh", limit=30, window_seconds=60)
# Per client address; the service also limits codes per number and tries per code (ADR 0013).
code_request_limiter = RateLimiter("login-code", limit=10, window_seconds=600)
code_verify_limiter = RateLimiter("login-code-verify", limit=20, window_seconds=60)
password_limiter = RateLimiter("password-reset", limit=5, window_seconds=600)


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(register_limiter.dependency())],
    summary="Create a buyer or seller account and sign in",
)
def register(
    payload: RegisterRequest, request: Request, response: Response, session: DbSession
) -> UserResponse:
    user, tokens = auth_service.register(session, payload, transport.session_settings(request))
    transport.send_session(request, response, tokens)
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    dependencies=[Depends(login_limiter.dependency())],
    summary="Sign in with email and password",
)
def login(
    payload: LoginRequest, request: Request, response: Response, session: DbSession
) -> UserResponse:
    account = f"{account_limiter.name}:{str(payload.email).strip().lower()}"
    wait = account_limiter.retry_after(account)
    if wait is not None:
        raise TooManyRequestsError(retry_after_seconds=max(1, math.ceil(wait)))
    try:
        user, tokens = auth_service.authenticate(
            session,
            str(payload.email),
            payload.password,
            transport.session_settings(request),
            remember=payload.remember,
            code=payload.code,
        )
    except (auth_service.InvalidCredentialsError, auth_service.TwoFactorInvalidError):
        account_limiter.hit(account)  # wrong codes count like wrong passwords (M10a)
        raise
    transport.send_session(request, response, tokens)
    return UserResponse.model_validate(user)


@router.post(
    "/otp/request",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(code_request_limiter.dependency())],
    summary="Text a 6-digit sign-in code to a Nepali mobile number",
)
def request_login_code(payload: LoginCodeRequest, session: DbSession) -> LoginCodeSent:
    wait = auth_service.request_login_code(session, payload.phone, get_settings())
    return LoginCodeSent(resend_after=wait)


@router.post(
    "/otp/verify",
    dependencies=[Depends(code_verify_limiter.dependency())],
    summary="Sign in with the texted code; a new number becomes a buyer account",
)
def verify_login_code(
    payload: LoginCodeVerify, request: Request, response: Response, session: DbSession
) -> PhoneSignInResponse:
    user, tokens, created = auth_service.verify_login_code(
        session,
        phone=payload.phone,
        code=payload.code,
        full_name=payload.full_name,
        remember=payload.remember,
        settings=transport.session_settings(request),
    )
    transport.send_session(request, response, tokens)
    return PhoneSignInResponse(user=UserResponse.model_validate(user), is_new=created)


@router.post(
    "/password/forgot",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(password_limiter.dependency())],
    summary="Email a password reset link (the answer is the same whether or not the email exists)",
)
def forgot_password(
    payload: PasswordForgotRequest, session: DbSession, later: BackgroundTasks
) -> None:
    auth_service.request_password_reset(session, str(payload.email), get_settings(), later)


@router.post(
    "/password/reset",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(password_limiter.dependency())],
    summary="Set a new password with a reset link; signs out every device",
)
def reset_password(payload: PasswordResetRequest, session: DbSession) -> None:
    auth_service.reset_password(session, payload.token, payload.password)


@router.get("/google/config", summary="Whether sign-in with Google is set up, and its client ID")
def google_config() -> GoogleConfig:
    settings = get_settings()
    client_id = settings.google_client_id.strip() or None
    return GoogleConfig(
        client_id=client_id, android=client_id is not None and settings.google_android
    )


@router.post(
    "/google",
    dependencies=[Depends(login_limiter.dependency())],
    summary="Sign in or sign up with a Google ID token (buyers and sellers)",
)
def google_sign_in(
    payload: GoogleSignInRequest, request: Request, response: Response, session: DbSession
) -> GoogleSignInResponse:
    settings = transport.session_settings(request)
    identity = google.verify(payload.credential, settings.google_client_id.strip())
    user, tokens, created = auth_service.google_sign_in(session, identity, payload, settings)
    transport.send_session(request, response, tokens)
    return GoogleSignInResponse(user=UserResponse.model_validate(user), created=created)


@router.post(
    "/refresh",
    dependencies=[Depends(refresh_limiter.dependency())],
    summary="Go on with a session: new tokens, sent back the way the refresh token came",
)
def refresh(request: Request, response: Response, session: DbSession) -> UserResponse:
    token = transport.refresh_token(request)
    if not token:
        raise NotAuthenticatedError()
    verify_csrf(request)
    user, tokens = auth_service.refresh(session, token, transport.session_settings(request))
    transport.send_session(request, response, tokens)
    return UserResponse.model_validate(user)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out: end this session (and clear its cookies)",
)
def logout(request: Request, response: Response, session: DbSession) -> None:
    # Only enforce CSRF when there is a session to protect; a stale tab can always sign out.
    if request.cookies.get(CSRF_COOKIE):
        verify_csrf(request)
    # Ends the session itself: copies of the tokens stop working too (ADR 0021).
    auth_service.sign_out(
        session,
        [transport.access_token(request), transport.refresh_token(request)],
        get_settings(),
    )
    transport.end_session(request, response)


@router.get("/me", summary="The signed-in user")
def me(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)


# --- Two-step sign-in for admins (M10a) -------------------------------------------------------

two_factor_limiter = RateLimiter("two-factor", limit=10, window_seconds=900)
TWO_FACTOR_LIMITED = [Depends(limit_per_user(two_factor_limiter))]
AdminUser = Annotated[User, Depends(require_roles(UserRole.ADMIN))]


@router.get("/2fa", summary="Whether my two-step sign-in is on")
def two_factor_status(user: AdminUser, session: DbSession) -> TwoFactorStatus:
    return TwoFactorStatus(
        enabled=auth_service.two_factor_enabled(session, user.id),
        recovery_codes_left=auth_service.recovery_codes_left(session, user.id),
    )


@router.post(
    "/2fa/setup",
    dependencies=TWO_FACTOR_LIMITED,
    summary="Start two-step sign-in: a secret to add to an authenticator app",
)
def two_factor_setup(user: AdminUser, session: DbSession) -> TwoFactorSetupOut:
    setup = auth_service.start_two_factor(session, user)
    return TwoFactorSetupOut(secret=setup.secret, otpauth_uri=setup.otpauth_uri)


@router.post(
    "/2fa/enable",
    dependencies=TWO_FACTOR_LIMITED,
    summary="Confirm with one code; returns 10 single-use recovery codes, shown once",
)
def two_factor_enable(user: AdminUser, session: DbSession, body: TwoFactorCode) -> RecoveryCodesOut:
    return RecoveryCodesOut(codes=auth_service.enable_two_factor(session, user, body.code))


@router.post(
    "/2fa/recovery-codes",
    dependencies=TWO_FACTOR_LIMITED,
    summary="Replace my recovery codes (needs a current code)",
)
def two_factor_recovery_codes(
    user: AdminUser, session: DbSession, body: TwoFactorCode
) -> RecoveryCodesOut:
    return RecoveryCodesOut(codes=auth_service.regenerate_recovery_codes(session, user, body.code))


@router.post(
    "/2fa/disable",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=TWO_FACTOR_LIMITED,
    summary="Turn two-step sign-in off (needs my password and a code)",
)
def two_factor_disable(user: AdminUser, session: DbSession, body: TwoFactorDisable) -> None:
    auth_service.disable_two_factor(session, user, body.password, body.code)
