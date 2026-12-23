"""Orders their seller does not send (ADR 0041).

Every order has a last day for the seller to hand the parcel over. On the morning before, the
seller gets a reminder. Once that day is over the order is cancelled, and whatever the buyer paid
goes back. `app/jobs/ship_deadline.py` runs this every few minutes.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.modules.delivery import service as delivery_service
from app.modules.escrow import deadlines
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Order, OrderStatus
from app.modules.notifications import service as notifications_service
from app.modules.orders import service as orders_service

log = logging.getLogger(__name__)

REMIND_FROM_HOUR = 8  # the day before, Kathmandu time: nobody is woken up by it
# The reasons in the order's history; the web app words them.
NOT_SENT = "not_sent_in_time"
NOT_SENT_AGAIN = "not_sent_again"


@dataclass
class UnsentReport:
    reminded: int = 0
    ended: int = 0
    failed: int = 0


def sweep(session: Session, now: datetime | None = None) -> UnsentReport:
    """End the orders whose last day is over, then remind sellers of the ones due next. Commits
    order by order; run again, it does nothing twice."""
    now = now or datetime.now(UTC)
    report = UnsentReport()
    yesterday = deadlines.day_of(now) - timedelta(days=1)
    for order_id in escrow_service.to_send_until(session, yesterday):
        try:
            report.ended += _end(session, order_id, now)
        except Exception:  # one broken order must not keep the money of all the others
            session.rollback()
            log.exception("order %s is past its last day but could not be ended", order_id)
            report.failed += 1
    tomorrow = deadlines.day_of(now - timedelta(hours=REMIND_FROM_HOUR)) + timedelta(days=1)
    for order_id in escrow_service.to_send_until(session, tomorrow):
        report.reminded += _remind(session, order_id, now)
    return report


def _end(session: Session, order_id: uuid.UUID, now: datetime) -> bool:
    order = escrow_service.lock_order(session, order_id)
    if order is None or not deadlines.is_over(deadlines.still_to_send(order), now):
        session.rollback()  # sent or cancelled since the list was read
        return False
    again = order.status is OrderStatus.FAILED_DELIVERY
    escrow_service.transition(
        session,
        order.id,
        orders_service.unsent_target(session, order),
        actor=escrow_service.SYSTEM,
        idempotency_key=f"unsent:{order.id}:{order.ship_by}",
        reason=NOT_SENT_AGAIN if again else NOT_SENT,
        now=now,
    )
    session.refresh(order)
    orders_service.send_refund(session, order)
    return True


def _remind(session: Session, order_id: uuid.UUID, now: datetime) -> bool:
    order = escrow_service.get_order(session, order_id)
    if order is None or order.ship_by is None or deadlines.is_over(order.ship_by, now):
        return False
    if _out_of_attempts(session, order):
        return False  # the seller cannot send it again; it ends by itself or an admin closes it
    note = notifications_service.ship_reminder(
        session,
        order_id=order.id,
        number=order.number,
        seller_id=order.seller_id,
        ship_by=order.ship_by,
    )
    session.commit()
    return note is not None


def _out_of_attempts(session: Session, order: Order) -> bool:
    if order.status is not OrderStatus.FAILED_DELIVERY:
        return False
    task = delivery_service.latest_task(session, order.id)
    return task is not None and task.attempt_no >= escrow_service.MAX_DELIVERY_ATTEMPTS
