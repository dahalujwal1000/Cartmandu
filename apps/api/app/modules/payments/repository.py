"""Payment queries. Used only by payments.service."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.payments.models import Payment, PaymentPurpose, PaymentStatus


def lock(session: Session, payment_id: uuid.UUID) -> Payment | None:
    return session.scalars(
        select(Payment).where(Payment.id == payment_id).with_for_update()
    ).first()


def latest_open(session: Session, checkout_id: uuid.UUID) -> Payment | None:
    return session.scalars(
        select(Payment)
        .where(
            Payment.checkout_id == checkout_id,
            Payment.purpose.in_((PaymentPurpose.PREPAID, PaymentPurpose.DEPOSIT)),
            Payment.status == PaymentStatus.INITIATED,
        )
        .order_by(Payment.created_at.desc())
    ).first()
