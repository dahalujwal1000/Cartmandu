"""Delivery queries. Used only by delivery.service."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.delivery.models import ACTIVE, DeliveryOtp, DeliveryTask


def lock_task(session: Session, task_id: uuid.UUID) -> DeliveryTask | None:
    return session.scalars(
        select(DeliveryTask).where(DeliveryTask.id == task_id).with_for_update()
    ).first()


def lock_otp(session: Session, task_id: uuid.UUID) -> DeliveryOtp | None:
    return session.scalars(
        select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == task_id).with_for_update()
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
