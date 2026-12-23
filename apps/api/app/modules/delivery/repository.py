"""Delivery queries. Used only by delivery.service."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.db import for_update
from app.modules.delivery.models import (
    ACTIVE,
    CashHandover,
    DeliveryOtp,
    DeliveryTask,
    TaskStatus,
)


def lock_task(session: Session, task_id: uuid.UUID) -> DeliveryTask | None:
    return session.scalars(
        for_update(select(DeliveryTask).where(DeliveryTask.id == task_id))
    ).first()


def lock_latest_task(session: Session, order_id: uuid.UUID) -> DeliveryTask | None:
    return session.scalars(
        for_update(
            select(DeliveryTask)
            .where(DeliveryTask.order_id == order_id)
            .order_by(DeliveryTask.attempt_no.desc())
            .limit(1)
        )
    ).first()


def lock_otp(session: Session, task_id: uuid.UUID) -> DeliveryOtp | None:
    return session.scalars(
        for_update(select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == task_id))
    ).first()


def get_otp(session: Session, task_id: uuid.UUID) -> DeliveryOtp | None:
    return session.scalars(
        select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == task_id)
    ).first()


def tasks_for_order(session: Session, order_id: uuid.UUID) -> Sequence[DeliveryTask]:
    return session.scalars(
        select(DeliveryTask)
        .where(DeliveryTask.order_id == order_id)
        .order_by(DeliveryTask.attempt_no)
    ).all()


def active_tasks_for_rider(session: Session, rider_id: uuid.UUID) -> Sequence[DeliveryTask]:
    return session.scalars(
        select(DeliveryTask)
        .where(DeliveryTask.rider_id == rider_id, DeliveryTask.status.in_(ACTIVE))
        .order_by(DeliveryTask.created_at)
    ).all()


def active_load(session: Session, rider_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    rows = session.execute(
        select(DeliveryTask.rider_id, func.count())
        .where(DeliveryTask.rider_id.in_(rider_ids), DeliveryTask.status.in_(ACTIVE))
        .group_by(DeliveryTask.rider_id)
    ).all()
    return {rider_id: count for rider_id, count in rows}


def tasks_for_orders(session: Session, order_ids: Sequence[uuid.UUID]) -> Sequence[DeliveryTask]:
    if not order_ids:
        return []
    return session.scalars(
        select(DeliveryTask)
        .where(DeliveryTask.order_id.in_(order_ids))
        .order_by(DeliveryTask.order_id, DeliveryTask.attempt_no)
    ).all()


def otps_for_tasks(session: Session, task_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, DeliveryOtp]:
    if not task_ids:
        return {}
    otps = session.scalars(
        select(DeliveryOtp).where(DeliveryOtp.delivery_task_id.in_(task_ids))
    ).all()
    return {o.delivery_task_id: o for o in otps}


# --- Rider cash (Nepal roadmap N6) --------------------------------------------------------------


def lock_rider_cash(session: Session, rider_id: uuid.UUID) -> None:
    """Serialise handovers for one rider until the transaction ends (no row of another module
    is locked: an advisory lock keyed on the rider)."""
    session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"rider-cash:{rider_id}"},
    )


def collected_by_rider(session: Session) -> dict[uuid.UUID, int]:
    rows = session.execute(
        select(DeliveryTask.rider_id, func.coalesce(func.sum(DeliveryTask.cod_collected_paisa), 0))
        .where(DeliveryTask.status == TaskStatus.DELIVERED)
        .group_by(DeliveryTask.rider_id)
    ).all()
    return {rider: int(total) for rider, total in rows}


def handed_over_by_rider(session: Session) -> dict[uuid.UUID, tuple[int, datetime]]:
    rows = session.execute(
        select(
            CashHandover.rider_id,
            func.sum(CashHandover.amount_paisa),
            func.max(CashHandover.created_at),
        ).group_by(CashHandover.rider_id)
    ).all()
    return {rider: (int(total), last) for rider, total, last in rows}


def collected(session: Session, rider_id: uuid.UUID) -> int:
    return int(
        session.scalar(
            select(func.coalesce(func.sum(DeliveryTask.cod_collected_paisa), 0)).where(
                DeliveryTask.rider_id == rider_id, DeliveryTask.status == TaskStatus.DELIVERED
            )
        )
        or 0
    )


def handed_over(session: Session, rider_id: uuid.UUID) -> int:
    return int(
        session.scalar(
            select(func.coalesce(func.sum(CashHandover.amount_paisa), 0)).where(
                CashHandover.rider_id == rider_id
            )
        )
        or 0
    )


def recent_handovers(session: Session, rider_id: uuid.UUID, limit: int = 20) -> list[CashHandover]:
    return list(
        session.scalars(
            select(CashHandover)
            .where(CashHandover.rider_id == rider_id)
            .order_by(CashHandover.created_at.desc(), CashHandover.id)
            .limit(limit)
        )
    )


def handover_by_key(session: Session, key: str) -> CashHandover | None:
    return session.scalar(select(CashHandover).where(CashHandover.idempotency_key == key))
