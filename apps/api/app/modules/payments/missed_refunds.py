"""Refunds that were never sent.

Closing an order commits first and asks the gateway next. If the server stops in between, the
ledger says the buyer has their money and the gateway has never heard of it. The payment sweep
(`app/jobs/payment_sweep.py`) calls this to send what is missing.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow_service
from app.modules.payments import repository
from app.modules.payments import service as payments_service

LOOK_BACK = timedelta(days=7)
# An order closed just now is left alone: its own request may be talking to the gateway.
LEAVE_ALONE = timedelta(minutes=10)


def send(session: Session, now: datetime | None = None) -> int:
    """How many refunds were sent. Commits after each; run again, it sends nothing twice."""
    now = now or datetime.now(UTC)
    orders = escrow_service.refunded_between(session, now - LOOK_BACK, now - LEAVE_ALONE)
    sent = repository.orders_with_refund(session, [order.id for order in orders])
    count = 0
    for order_id in [order.id for order in orders if order.id not in sent]:
        order = escrow_service.lock_order(session, order_id)  # a second worker waits here
        if order is not None and payments_service.refund_order(session, order) is not None:
            count += 1
        session.commit()  # frees the lock when there was nothing to send
    return count
