"""Account settings and privacy (M4, ADR 0024)."""

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.deps import DbSession
from app.core.errors import NotAuthenticatedError
from app.core.rate_limit import RateLimiter
from app.modules.account import service
from app.modules.account.schemas import (
    AccountExport,
    DeleteAccount,
    NotificationSettings,
    NotificationSettingsUpdate,
    PasswordChange,
    ProfileUpdate,
)
from app.modules.auth import service as auth_service
from app.modules.auth import transport
from app.modules.auth.dependencies import CurrentUser, limit_per_user
from app.modules.users.schemas import UserResponse

router = APIRouter(prefix="/auth", tags=["account"])
account_limiter = RateLimiter("account", limit=20, window_seconds=60)
password_change_limiter = RateLimiter("password-change", limit=5, window_seconds=600)
export_limiter = RateLimiter("account-export", limit=1, window_seconds=3600)
LIMITED = [Depends(limit_per_user(account_limiter))]


@router.patch("/me", dependencies=LIMITED, summary="Change my name or contact number")
def update_me(user: CurrentUser, session: DbSession, body: ProfileUpdate) -> UserResponse:
    return service.update_profile(session, user, body)


@router.post(
    "/password/change",
    dependencies=[Depends(limit_per_user(password_change_limiter))],
    summary="Change my password; signs out every other browser",
)
def change_password(
    request: Request,
    response: Response,
    user: CurrentUser,
    session: DbSession,
    body: PasswordChange,
) -> UserResponse:
    token = transport.access_token(request)
    if not token:  # pragma: no cover - CurrentUser already needed it
        raise NotAuthenticatedError()
    changed, tokens = auth_service.change_password(
        session,
        token,
        body.current_password,
        body.new_password,
        transport.session_settings(request),
    )
    transport.send_session(request, response, tokens)
    return UserResponse.model_validate(changed)


@router.get(
    "/me/notifications", dependencies=LIMITED, summary="Which messages also go by email or SMS"
)
def get_notifications(user: CurrentUser) -> NotificationSettings:
    return service.notification_settings(user)


@router.put("/me/notifications", dependencies=LIMITED, summary="Turn email or SMS on or off")
def put_notifications(
    user: CurrentUser, session: DbSession, body: NotificationSettingsUpdate
) -> NotificationSettings:
    return service.update_notification_settings(session, user, body)


@router.get(
    "/me/export",
    dependencies=[Depends(limit_per_user(export_limiter))],
    summary="Download my data as JSON (once an hour)",
)
def export(user: CurrentUser, session: DbSession, response: Response) -> AccountExport:
    response.headers["Content-Disposition"] = 'attachment; filename="cartmandu-my-data.json"'
    return service.export(session, user)


@router.post(
    "/me/delete",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=LIMITED,
    summary="Delete my account: personal details are erased, orders and reviews stay anonymous",
)
def delete_me(
    request: Request,
    response: Response,
    user: CurrentUser,
    session: DbSession,
    body: DeleteAccount,
) -> None:
    service.delete_account(session, user, body)
    transport.end_session(request, response)
