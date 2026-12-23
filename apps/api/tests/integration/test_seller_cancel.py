"""A seller who cannot send an order says so (ADR 0041): the buyer gets everything back at once."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.models import Offer
from app.modules.delivery import service as delivery_service
from app.modules.delivery.models import FailureReason
from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, LedgerAccount, Order, OrderStatus
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration import test_admin
from tests.integration.test_notifications import kinds
from tests.integration.test_sellers import as_user, deliver, place, sa, sb, shop

__all__ = ["as_user", "sa", "sb", "shop"]  # fixtures used below

API = "/api/v1"
S = OrderStatus


@pytest.fixture
def buyer(db_session: Session) -> User:
    return make_user(db_session)


@pytest.fixture
def order(db_session: Session, shop: dict[str, Any], buyer: User) -> Order:
    """Paid, and waiting for SA to send one kettle (8 in stock)."""
    return place(db_session, buyer, shop["SA"].id, shop["offers"]["K1"])


def cancel(c: TestClient, order_id: uuid.UUID, key: str | None = None, **body: Any) -> Any:
    return c.post(
        f"{API}/seller/orders/{order_id}/cancel",
        json={"reason": "damaged", **body},
        headers={**csrf_headers(c), "Idempotency-Key": key or str(uuid.uuid4())},
    )


def stock(session: Session, offer_id: uuid.UUID) -> int:
    session.expire_all()
    found = session.get(Offer, offer_id)
    assert found is not None
    return found.stock


def test_the_buyer_gets_everything_back_and_reads_why(
    sa: TestClient, db_session: Session, buyer: User, order: Order
) -> None:
    r = cancel(sa, order.id)

    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["can_ship"]) == ("REFUNDED", False)
    assert escrow.balances(db_session, order.id)[LedgerAccount.ESCROW] == 0
    assert kinds(db_session, buyer.id)[-1] == "buyer.order_not_sent"
    db_session.refresh(order)
    last = max(order.events, key=lambda e: e.created_at)
    assert (last.actor_role, last.reason) == (ActorRole.SELLER, "damaged")


def test_an_item_that_is_gone_is_not_sold_again(
    sa: TestClient, db_session: Session, shop: dict[str, Any], order: Order
) -> None:
    r = cancel(sa, order.id, reason="out_of_stock", sold_out=[str(order.items[0].id)])

    assert r.status_code == 200, r.text
    assert stock(db_session, shop["offers"]["K1"]) == 0


def test_any_other_reason_puts_the_item_back_on_sale(
    sa: TestClient, db_session: Session, shop: dict[str, Any], order: Order
) -> None:
    before = stock(db_session, shop["offers"]["K1"])
    cancel(sa, order.id, reason="cannot_deliver")
    assert stock(db_session, shop["offers"]["K1"]) == before + 1


def test_another_reason_is_told_in_the_sellers_own_words(
    sa: TestClient, db_session: Session, order: Order
) -> None:
    assert cancel(sa, order.id, reason="other").status_code == 422
    r = cancel(sa, order.id, reason="other", note="  Our shop is flooded.  ")
    assert r.status_code == 200, r.text
    assert order.events[-1].reason == "Our shop is flooded."


ELSEWHERE = "11111111-1111-4111-8111-111111111111"


@pytest.mark.parametrize(
    ("body", "status"),
    [
        ({"reason": "out_of_stock"}, 422),  # which one is gone?
        ({"reason": "damaged", "sold_out": [ELSEWHERE]}, 422),
        ({"reason": "out_of_stock", "sold_out": [ELSEWHERE]}, 400),
        ({"reason": "changed my mind"}, 422),
    ],
    ids=["nothing named", "sold out with another reason", "not in this order", "unknown reason"],
)
def test_a_cancellation_that_makes_no_sense_changes_nothing(
    sa: TestClient, order: Order, body: dict[str, Any], status: int
) -> None:
    assert cancel(sa, order.id, **body).status_code == status
    assert order.status is S.PAID_HELD


def test_pressing_twice_cancels_once(sa: TestClient, db_session: Session, order: Order) -> None:
    first, again = (cancel(sa, order.id, key="same-key-1") for _ in range(2))
    assert first.status_code == again.status_code == 200
    assert len(escrow.ledger_entries(db_session, order.id)) == 4  # paid in, paid back


@pytest.mark.parametrize(
    ("cod", "ends_as"), [(False, "REFUNDED"), (True, "CANCELLED")], ids=["paid", "cash"]
)
def test_an_order_that_came_back_can_be_ended_instead_of_sent_again(
    sa: TestClient, db_session: Session, shop: dict[str, Any], buyer: User, cod: bool, ends_as: str
) -> None:
    make_user(db_session, UserRole.RIDER)
    world = {"buyer": buyer, "SA": shop["SA"], "kettle": shop["offers"]["K1"]}
    order = test_admin.place(db_session, world, cod=cod)
    task = test_admin.ship(db_session, world, order)
    delivery_service.failed(db_session, task.rider_id, task.id, FailureReason.NOT_HOME)
    [row] = sa.get(f"{API}/seller/orders", params={"view": "failed_delivery"}).json()["items"]
    assert row["can_cancel"] is True

    r = cancel(sa, order.id, reason="damaged")

    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["can_cancel"]) == (ends_as, False)
    assert escrow.invariant_violations(db_session, order.id) == []


def test_not_an_order_of_another_shop_or_one_that_has_left(
    sa: TestClient, sb: TestClient, db_session: Session, shop: dict[str, Any], order: Order
) -> None:
    assert cancel(sb, order.id).status_code == 404
    deliver(db_session, order, shop["SA"].id, make_user(db_session, UserRole.RIDER))
    assert cancel(sa, order.id).status_code == 409
