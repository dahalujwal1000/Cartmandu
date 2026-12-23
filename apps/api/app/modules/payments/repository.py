"""Payment queries. Used only by payments.service."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import String, cast, exists, select
from sqlalchemy.orm import Session, aliased

from app.modules.payments.models import Payment, PaymentPurpose, PaymentStatus

COLLECTING = (PaymentPurpose.PREPAID, PaymentPurpose.DEPOSIT)
SWEEP_BATCH = 50


def lock(session: Session, payment_id: uuid.UUID, *, skip_locked: bool = False) -> Payment | None:
    """Lock one payment row. With `skip_locked`, a row another worker holds returns None."""
    return session.scalars(
        select(Payment)
        .where(Payment.id == payment_id)
        .with_for_update(skip_locked=skip_locked)
        .execution_options(populate_existing=True)
    ).first()


def latest_open(session: Session, checkout_id: uuid.UUID) -> Payment | None:
    return session.scalars(
        select(Payment)
        .where(
            Payment.checkout_id == checkout_id,
            Payment.purpose.in_(COLLECTING),
            Payment.status == PaymentStatus.INITIATED,
        )
        .order_by(Payment.created_at.desc())
    ).first()


def open_for_checkouts(
    session: Session, checkout_ids: Sequence[uuid.UUID], started_after: datetime
) -> Sequence[Payment]:
    """Payments still waiting for the buyer, oldest first."""
    return session.scalars(
        select(Payment)
        .where(
            Payment.checkout_id.in_(checkout_ids),
            Payment.purpose.in_(COLLECTING),
            Payment.status == PaymentStatus.INITIATED,
            Payment.created_at > started_after,
        )
        .order_by(Payment.created_at)
    ).all()


def stale_open_ids(
    session: Session, started_before: datetime, checked_before: datetime
) -> Sequence[uuid.UUID]:
    """Open collecting payments started before the timeout and not looked at recently."""
    return session.scalars(
        select(Payment.id)
        .where(
            Payment.purpose.in_(COLLECTING),
            Payment.status == PaymentStatus.INITIATED,
            Payment.created_at < started_before,
            Payment.updated_at < checked_before,
        )
        .order_by(Payment.created_at)
        .limit(SWEEP_BATCH)
    ).all()


def refunds_to_retry_ids(session: Session, tried_before: datetime) -> Sequence[uuid.UUID]:
    return session.scalars(
        select(Payment.id)
        .where(
            Payment.purpose == PaymentPurpose.REFUND,
            Payment.status == PaymentStatus.INITIATED,
            Payment.failure_reason == "refund_retry",
            Payment.updated_at < tried_before,
        )
        .order_by(Payment.created_at)
        .limit(SWEEP_BATCH)
    ).all()


def refund_due_without_refund_ids(session: Session, flag: str) -> Sequence[uuid.UUID]:
    """Late payments flagged for refund whose refund row was never written (a crash between)."""
    refund = aliased(Payment)
    return session.scalars(
        select(Payment.id)
        .where(
            Payment.status == PaymentStatus.COMPLETED,
            Payment.failure_reason == flag,
            ~exists().where(
                refund.purpose == PaymentPurpose.REFUND,
                refund.raw_response["refund_of"].astext == cast(Payment.id, String),
            ),
        )
        .limit(SWEEP_BATCH)
    ).all()


def completed_for_checkout(
    session: Session, checkout_id: uuid.UUID, purpose: PaymentPurpose
) -> Payment | None:
    return session.scalars(
        select(Payment)
        .where(
            Payment.checkout_id == checkout_id,
            Payment.purpose == purpose,
            Payment.status == PaymentStatus.COMPLETED,
        )
        .order_by(Payment.created_at.desc())
    ).first()


def refund_for_order(session: Session, order_id: uuid.UUID) -> Payment | None:
    return session.scalars(
        select(Payment).where(
            Payment.order_id == order_id, Payment.purpose == PaymentPurpose.REFUND
        )
    ).first()


def orders_with_refund(session: Session, order_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
    found = session.scalars(
        select(Payment.order_id).where(
            Payment.order_id.in_(order_ids), Payment.purpose == PaymentPurpose.REFUND
        )
    )
    return {order_id for order_id in found if order_id is not None}


def refunds_for_checkout(session: Session, checkout_id: uuid.UUID) -> Sequence[Payment]:
    return session.scalars(
        select(Payment)
        .where(Payment.checkout_id == checkout_id, Payment.purpose == PaymentPurpose.REFUND)
        .order_by(Payment.created_at)
    ).all()
