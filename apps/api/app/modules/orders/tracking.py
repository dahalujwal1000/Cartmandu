"""A guest finds an order by its number and phone, on any device (ADR 0046)."""

import math

from sqlalchemy.orm import Session

from app.core.errors import TooManyRequestsError
from app.core.rate_limit import RateLimiter
from app.modules.escrow import lookups
from app.modules.escrow.service import Order, OrderNotFoundError
from app.modules.orders.schemas import TrackedEvent, TrackedItem, TrackedOrder
from app.modules.users import service as users_service

# Order numbers count upwards, so guessing must be slow from any number of addresses. Only wrong
# answers count: people look again and again at their own order.
WRONG_ANSWERS = 5
wrong_phone_limiter = RateLimiter("lookup-phone", limit=WRONG_ANSWERS, window_seconds=900)
wrong_number_limiter = RateLimiter("lookup-number", limit=WRONG_ANSWERS, window_seconds=900)


def find(session: Session, number: str, phone: str) -> TrackedOrder:
    keys = [(wrong_phone_limiter, lookups.parse_mobile(phone))]
    if parsed := lookups.parse_number(number):
        keys.append((wrong_number_limiter, f"{parsed[0]}-{parsed[1]}"))
    waits = [limiter.retry_after(key) for limiter, key in keys]
    if wait := max((w for w in waits if w is not None), default=None):
        raise TooManyRequestsError(retry_after_seconds=max(1, math.ceil(wait)))
    order = lookups.guest_order(session, number, phone)
    if order is None:
        for limiter, key in keys:
            limiter.hit(key)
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
        events=[TrackedEvent(status=e.to_status, at=e.created_at) for e in order.events],
    )
