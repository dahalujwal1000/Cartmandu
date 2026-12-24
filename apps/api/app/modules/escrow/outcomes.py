"""How the orders of a shop ended (ADR 0043). It only reads: `service` alone changes a state."""

import enum
import uuid
from collections import Counter
from collections.abc import Collection
from datetime import datetime

from sqlalchemy import ColumnElement, and_, case, func, or_, select, tuple_
from sqlalchemy.orm import Session

from app.modules.escrow.models import (
    PROBLEM_AT_DOOR,
    ActorRole,
    Order,
    OrderEvent,
    OrderStatus,
)

# Ended before the parcel left (docs/state-machines.md). An order that ends after a failed
# delivery (T17, T18) is not the shop's doing: nobody was there, or the buyer did not take it.
# Unless the buyer opened the parcel at the door and it was wrong (ADR 0044).
ENDED_UNSENT = ("T8", "T10", "T10b")


class Outcome(enum.StrEnum):
    """An order counts once, for the first of these that is true."""

    CANCELLED = "cancelled"  # the shop could not send it, or let its last day pass
    RETURNED = "returned"  # paid back after the buyer had it, or given back at the door
    LATE = "late"  # after the last day the buyer was promised
    POORLY_RATED = "poorly_rated"
    GOOD = "good"


def _has_event(*conditions: ColumnElement[bool]) -> ColumnElement[bool]:
    return select(OrderEvent.id).where(OrderEvent.order_id == Order.id, *conditions).exists()


def by_seller(
    session: Session,
    seller_ids: Collection[uuid.UUID],
    *,
    since: datetime,
    poorly_rated: Collection[tuple[uuid.UUID, datetime]],
) -> dict[uuid.UUID, Counter[Outcome]]:
    """Orders placed since then that have ended, by seller and outcome. Orders that the buyer
    ended or never paid are left out. `poorly_rated` names an order by its buyer and the moment it
    was delivered, which is what a review remembers."""
    unsent = _has_event(
        OrderEvent.transition.in_(ENDED_UNSENT), OrderEvent.actor_role != ActorRole.BUYER
    )
    second_trip = _has_event(OrderEvent.to_status == OrderStatus.FAILED_DELIVERY)
    given_back = and_(
        Order.status.in_((OrderStatus.REFUNDED, OrderStatus.CANCELLED)),
        _has_event(
            OrderEvent.to_status == OrderStatus.FAILED_DELIVERY,
            OrderEvent.reason.startswith(PROBLEM_AT_DOOR),
        ),
    )
    day = func.date(func.timezone("Asia/Kathmandu", Order.completed_at))
    outcome = case(
        (unsent, Outcome.CANCELLED.value),
        (or_(Order.status == OrderStatus.REFUNDED, given_back), Outcome.RETURNED.value),
        (and_(day > Order.latest_date, ~second_trip), Outcome.LATE.value),
        (
            tuple_(Order.buyer_id, Order.completed_at).in_(list(poorly_rated)),
            Outcome.POORLY_RATED.value,
        ),
        else_=Outcome.GOOD.value,
    )
    ended = (
        select(Order.seller_id, outcome.label("outcome"))
        .where(
            Order.seller_id.in_(seller_ids),
            Order.created_at >= since,
            or_(Order.completed_at.is_not(None), unsent, given_back),
        )
        .subquery()
    )
    found: dict[uuid.UUID, Counter[Outcome]] = {s: Counter() for s in seller_ids}
    for seller_id, name, count in session.execute(
        select(ended.c.seller_id, ended.c.outcome, func.count()).group_by(
            ended.c.seller_id, ended.c.outcome
        )
    ):
        found[seller_id][Outcome(name)] = count
    return found


def delivered_total(session: Session, seller_id: uuid.UUID) -> int:
    """All orders that reached their buyer and stayed there."""
    query = (
        select(func.count())
        .select_from(Order)
        .where(Order.seller_id == seller_id, Order.status == OrderStatus.COMPLETED)
    )
    return int(session.scalar(query) or 0)
