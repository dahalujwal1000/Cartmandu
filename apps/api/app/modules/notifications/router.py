"""The signed-in user's notifications (R22, ADR 0016). Everyone sees only their own."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth import service as auth_service
from app.modules.auth import transport
from app.modules.auth.dependencies import CurrentUser, limit_per_user
from app.modules.notifications import service
from app.modules.notifications.schemas import NotificationPage, PhoneRegistration, UnreadCount

router = APIRouter(prefix="/notifications", tags=["notifications"])
limiter = RateLimiter("notifications", limit=120, window_seconds=60)
LIMITED = [Depends(limit_per_user(limiter))]


@router.get("", dependencies=LIMITED, summary="My notifications, newest first")
def list_notifications(
    user: CurrentUser,
    session: DbSession,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> NotificationPage:
    return service.list_for(session, user.id, offset=offset)


@router.get("/unread", dependencies=LIMITED, summary="How many are unread (for the header bell)")
def unread(user: CurrentUser, session: DbSession) -> UnreadCount:
    return service.unread(session, user.id)


@router.post(
    "/read",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=LIMITED,
    summary="Mark all my notifications read",
)
def mark_all_read(user: CurrentUser, session: DbSession) -> None:
    service.mark_all_read(session, user.id)


@router.put(
    "/phone",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=LIMITED,
    summary="Send my order messages to this phone too, until it is signed out (Android app)",
)
def register_phone(
    body: PhoneRegistration, user: CurrentUser, request: Request, session: DbSession
) -> None:
    token = transport.access_token(request) or ""
    auth_service.register_phone(session, token, body.installation_id, get_settings())


@router.post(
    "/{notification_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=LIMITED,
    summary="Mark one notification read",
)
def mark_read(notification_id: uuid.UUID, user: CurrentUser, session: DbSession) -> None:
    service.mark_read(session, user.id, notification_id)
