"""Audit log queries. Used only by admin.service."""

from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.admin.models import AuditLog


def add(session: Session, row: AuditLog) -> None:
    session.add(row)
    session.flush()


def find_by_key(session: Session, key: str) -> AuditLog | None:
    return session.scalar(select(AuditLog).where(AuditLog.idempotency_key == key))


def list_entries(
    session: Session, *, entity_type: str | None, limit: int, offset: int
) -> tuple[Sequence[AuditLog], int]:
    query = select(AuditLog)
    if entity_type is not None:
        query = query.where(AuditLog.entity_type == entity_type)
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = session.scalars(
        query.order_by(AuditLog.created_at.desc(), AuditLog.id).limit(limit).offset(offset)
    ).all()
    return rows, total
