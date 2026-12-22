"""Paying later for an order that still waits for its online payment (ADR 0009)."""

import uuid
from collections.abc import Sequence

from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.modules.checkout.schemas import PaymentRedirect
from app.modules.escrow.service import Order, OrderStatus
from app.modules.orders.schemas import PaymentDue
from app.modules.payments import service as payments_service


class PaymentNotOpenError(ConflictError):
    code = "payment_not_open"
    title = "This order is not waiting for a payment any more"


def dues(session: Session, orders: Sequence[Order]) -> dict[uuid.UUID, PaymentDue]:
    """What is still to be paid online, by order."""
    waiting = {o.id: o.checkout_id for o in orders if o.status is OrderStatus.PAYMENT_PENDING}
    by_checkout = payments_service.due(session, list(set(waiting.values())))
    return {
        order_id: PaymentDue.model_validate(by_checkout[checkout_id], from_attributes=True)
        for order_id, checkout_id in waiting.items()
        if checkout_id in by_checkout
    }


def pay(session: Session, order: Order) -> PaymentRedirect:
    """Back to the payment an order waits for. The time to pay does not start again."""
    waiting = order.status is OrderStatus.PAYMENT_PENDING
    redirect = payments_service.pay_again(session, order.checkout) if waiting else None
    if redirect is None:
        raise PaymentNotOpenError()
    return PaymentRedirect(url=redirect.url, form_fields=redirect.form_fields)
