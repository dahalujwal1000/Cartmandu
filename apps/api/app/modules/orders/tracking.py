"""A guest finds an order by its number and phone, on any device (ADR 0046)."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.phone import parse_mobile
from app.core.rate_limit import WrongAnswers
from app.modules.escrow import lookups
from app.modules.escrow.service import Order, OrderNotFoundError
from app.modules.orders import arrival
from app.modules.orders.schemas import TrackedEvent, TrackedItem, TrackedOrder
from app.modules.users import service as users_service

# Order numbers count upwards, so guessing must be slow from any number of addresses.
wrong_answers = WrongAnswers("order-lookup-wrong")


def find(session: Session, number: str, phone: str) -> TrackedOrder:
    parsed = lookups.parse_number(number)
    if parsed is None:  # half a number can find nothing, so it is no guess either
        raise OrderNotFoundError()
    keys = [f"phone:{parse_mobile(phone)}", f"number:{parsed}"]
    wrong_answers.check(*keys)
    order = lookups.guest_order(session, number, phone)
    if order is None:
        wrong_answers.add(*keys)
        raise OrderNotFoundError()  # one answer: never say which of the two was wrong
    return _tracked(session, order)


def _tracked(session: Session, order: Order) -> TrackedOrder:
    seller = users_service.get_seller_summaries(session, [order.seller_id]).get(order.seller_id)
    return TrackedOrder(
        number=order.number,
        placed_at=order.created_at,
        status=order.status,
        payment_method=order.payment_method,
        seller_name=seller.business_name if seller else "",
        items=[TrackedItem.model_validate(i, from_attributes=True) for i in order.items],
        earliest_date=order.earliest_date,
        latest_date=order.latest_date,
        expected_now=arrival.expected_now(order, datetime.now(UTC)),
        pickup=order.pickup,
        events=[TrackedEvent(status=e.to_status, at=e.created_at) for e in order.events],
    )
