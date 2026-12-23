"""What a seller has earned but a buyer can still get back (ADR 0010, point 8)."""

import uuid
from datetime import date, datetime, time, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.catalog.service import KATHMANDU
from app.modules.escrow import deadlines
from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, Order, OrderStatus
from app.modules.escrow.payouts import on_hold
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import make_user
from tests.integration.test_sellers import (
    API,
    COMMISSION,
    KETTLE_TOTAL,
    as_user,
    deliver,
    place,
    sa,
    sb,
    shop,
)

__all__ = ["as_user", "sa", "sb", "shop"]  # fixtures used below

S = OrderStatus
NET = KETTLE_TOTAL - COMMISSION
WINDOW = timedelta(days=get_settings().return_window_days)


@pytest.fixture
def buyer(db_session: Session) -> User:
    return make_user(db_session)


@pytest.fixture
def rider(db_session: Session) -> User:
    return make_user(db_session, UserRole.RIDER)


@pytest.fixture
def delivered(db_session: Session, shop: dict[str, Any], buyer: User, rider: User) -> Any:
    """Makes orders that were delivered some days ago, at noon in Kathmandu."""

    def make(days_ago: int = 0) -> Order:
        order = place(db_session, buyer, shop["SA"].id, shop["offers"]["K1"])
        deliver(db_session, order, shop["SA"].id, rider)
        order.completed_at = at_noon(-days_ago)
        db_session.commit()
        return order

    return make


def today() -> date:
    return datetime.now(KATHMANDU).date()


def at_noon(days: int) -> datetime:
    return datetime.combine(today() + timedelta(days=days), time(12), tzinfo=KATHMANDU)


def by_buyer(
    session: Session, order: Order, target: OrderStatus, now: datetime | None = None
) -> None:
    escrow.transition(
        session,
        order.id,
        target,
        actor=escrow.Actor(ActorRole.BUYER, order.buyer_id),
        idempotency_key=f"{target.value}-{uuid.uuid4()}",
        reason="not_as_described",
        now=now,
    )


def payouts(c: TestClient) -> dict[str, Any]:
    r = c.get(f"{API}/seller/payouts")
    assert r.status_code == 200, r.text
    return dict(r.json())


def test_a_delivered_order_is_on_hold_until_it_can_no_longer_be_returned(
    sa: TestClient, delivered: Any
) -> None:
    delivered(days_ago=2)
    free_on = (today() - timedelta(days=2) + WINDOW).isoformat()

    p = payouts(sa)

    assert (p["ready_paisa"], p["on_hold_paisa"], p["balance_paisa"]) == (0, NET, NET)
    assert p["holds"] == [{"day": free_on, "paisa": NET, "orders": 1}]
    assert [(e["on_hold"], e["free_on"]) for e in p["entries"]] == [("return_window", free_on)]


def test_after_the_return_window_the_money_is_ready(sa: TestClient, delivered: Any) -> None:
    delivered(days_ago=WINDOW.days + 1)

    p = payouts(sa)

    assert (p["ready_paisa"], p["on_hold_paisa"], p["holds"]) == (NET, 0, [])
    assert [(e["on_hold"], e["free_on"]) for e in p["entries"]] == [(None, None)]


@pytest.mark.parametrize(
    ("status", "why"), [(S.RETURN_REQUESTED, "return_open"), (S.DISPUTED, "dispute_open")]
)
def test_an_open_return_or_dispute_holds_the_money_without_a_date(
    sa: TestClient, db_session: Session, delivered: Any, status: OrderStatus, why: str
) -> None:
    order = delivered(days_ago=1)
    by_buyer(db_session, order, status)
    order.completed_at = at_noon(-WINDOW.days - 3)  # asked in time, not decided since
    db_session.commit()

    p = payouts(sa)

    assert (p["ready_paisa"], p["on_hold_paisa"]) == (0, NET)
    assert p["holds"] == [{"day": None, "paisa": NET, "orders": 1}]
    assert [(e["on_hold"], e["free_on"]) for e in p["entries"]] == [(why, None)]


def test_what_becomes_free_is_added_up_by_day_with_the_undecided_last(
    sa: TestClient, db_session: Session, delivered: Any
) -> None:
    by_buyer(db_session, delivered(days_ago=6), S.RETURN_REQUESTED)
    for days_ago in (1, 3, 3, WINDOW.days + 5):
        delivered(days_ago)

    p = payouts(sa)

    soon, later = ((today() - timedelta(days=d) + WINDOW).isoformat() for d in (3, 1))
    assert p["holds"] == [
        {"day": soon, "paisa": 2 * NET, "orders": 2},
        {"day": later, "paisa": NET, "orders": 1},
        {"day": None, "paisa": NET, "orders": 1},
    ]
    assert (p["ready_paisa"], p["on_hold_paisa"], p["balance_paisa"]) == (NET, 4 * NET, 5 * NET)


def test_nothing_is_on_hold_once_the_money_went_back(
    sa: TestClient, db_session: Session, shop: dict[str, Any], delivered: Any
) -> None:
    order = delivered(days_ago=1)
    by_buyer(db_session, order, S.RETURN_REQUESTED)
    escrow.transition(
        db_session,
        order.id,
        S.REFUNDED,
        actor=escrow.Actor(ActorRole.SELLER, shop["SA"].id),
        idempotency_key=f"refund-{order.id}",
        facts=escrow.Facts(item_received=True),
    )

    p = payouts(sa)

    assert (p["ready_paisa"], p["on_hold_paisa"], p["holds"]) == (0, 0, [])
    assert [e["on_hold"] for e in p["entries"]] == [None, None]


def test_money_still_in_escrow_is_not_on_hold_twice(
    sa: TestClient, db_session: Session, shop: dict[str, Any], buyer: User
) -> None:
    place(db_session, buyer, shop["SA"].id, shop["offers"]["K1"])

    p = payouts(sa)

    assert (p["held_paisa"], p["ready_paisa"], p["on_hold_paisa"]) == (KETTLE_TOTAL, 0, 0)


def test_money_is_free_as_soon_as_a_return_is_no_longer_possible(
    db_session: Session, shop: dict[str, Any], delivered: Any
) -> None:
    order = delivered(days_ago=0)
    last_moment = deadlines.return_window_ends(order.completed_at)
    too_late = last_moment + timedelta(seconds=1)

    assert [h.order_id for h in on_hold(db_session, shop["SA"].id, last_moment)] == [order.id]
    assert on_hold(db_session, shop["SA"].id, too_late) == []
    with pytest.raises(escrow.GuardFailedError):
        by_buyer(db_session, order, S.RETURN_REQUESTED, now=too_late)


def test_another_seller_sees_none_of_it(sb: TestClient, delivered: Any) -> None:
    delivered(days_ago=1)

    p = payouts(sb)

    assert (p["ready_paisa"], p["on_hold_paisa"], p["holds"]) == (0, 0, [])
