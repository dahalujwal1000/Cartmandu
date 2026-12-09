"""Database access for notifications. No business rules here."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.notifications.models import Notification


def page(
    session: Session, user_id: uuid.UUID, *, offset: int, limit: int
) -> tuple[Sequence[Notification], int]:
    total = session.scalar(
        select(func.count()).select_from(Notification).where(Notification.user_id == user_id)
    )
    rows = session.scalars(
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc(), Notification.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return rows, total or 0


def unread_count(session: Session, user_id: uuid.UUID) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
        or 0
    )


def mark_read(
    session: Session, user_id: uuid.UUID, at: datetime, notification_id: uuid.UUID | None = None
) -> int:
    query = update(Notification).where(
        Notification.user_id == user_id, Notification.read_at.is_(None)
    )
    if notification_id is not None:
        query = query.where(Notification.id == notification_id)
    result = session.execute(query.values(read_at=at))
    return int(getattr(result, "rowcount", 0) or 0)


def get_for_user(
    session: Session, user_id: uuid.UUID, notification_id: uuid.UUID
) -> Notification | None:
    return session.scalar(
        select(Notification).where(
            Notification.id == notification_id, Notification.user_id == user_id
        )
    )
