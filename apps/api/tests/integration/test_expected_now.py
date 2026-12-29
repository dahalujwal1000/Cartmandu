"""The last day to send an order can be the last day it was promised for. Then the buyer reads new
days, on the order page and in the lookup, and the promise itself stays (QA report of 2.4.0)."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, Order, OrderStatus
from app.modules.orders import arrival
from tests.integration.test_orders import ADDRESS, add, offers, place
from tests.integration.test_ship_deadline import today

__all__ = ["offers"]  # the fixture of the order tests

API = "/api/v1"


@pytest.fixture
def order(client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]) -> Order:
    """A cash order of a guest from the seller's own district, promised in 2 to 3 days."""
    add(client, offers["O1"])
    placed = place(client)
    assert placed.status_code == 201, placed.text
    found = db_session.get(Order, uuid.UUID(placed.json()["orders"][0]["id"]))
    assert found is not None
    return found


def days_ago(session: Session, order: Order, days: int) -> None:
    back = timedelta(days=days)
    order.created_at -= back
    order.earliest_date -= back
    order.latest_date -= back
    assert order.ship_by is not None
    order.ship_by -= back
    session.commit()


def send(session: Session, order: Order) -> None:
    escrow.transition(
        session,
        order.id,
        OrderStatus.SHIPPED,
        actor=escrow.Actor(role=ActorRole.SELLER, user_id=order.seller_id),
        idempotency_key=str(uuid.uuid4()),
        facts=escrow.Facts(rider_id=uuid.uuid4()),
    )


def seen(client: TestClient, order: Order) -> dict[str, Any]:
    """What the order page says. The lookup must say the same."""
    body: dict[str, Any] = client.get(f"{API}/orders/{order.id}").json()
    asked = {"number": order.number, "phone": ADDRESS["phone"]}
    found = client.post(f"{API}/orders/lookup", json=asked)
    assert found.status_code == 200, found.text
    assert found.json()["expected_now"] == body["expected_now"]
    return body


def days(first: date, last: date) -> dict[str, str]:
    return {"earliest_date": first.isoformat(), "latest_date": last.isoformat()}


def test_nothing_is_said_as_long_as_the_promise_can_be_kept(
    client: TestClient, order: Order
) -> None:
    assert seen(client, order)["expected_now"] is None


def test_sent_on_the_last_day_it_may_still_come_the_day_after(
    client: TestClient, db_session: Session, order: Order
) -> None:
    days_ago(db_session, order, 3)
    waiting = seen(client, order)
    assert waiting["ship_by"] == waiting["latest_date"] == today().isoformat()
    tomorrow = days(today(), today() + timedelta(days=1))
    assert waiting["expected_now"] == tomorrow

    send(db_session, order)

    sent = seen(client, order)
    assert sent["expected_now"] == tomorrow
    assert sent["latest_date"] == today().isoformat()  # the shop's record needs it


def test_the_road_to_another_district_counts(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    kaski = {**ADDRESS, "province": "Gandaki", "district": "Kaski", "municipality": "Pokhara"}
    placed = place(client, body={"address": kaski})
    found = db_session.get(Order, uuid.UUID(placed.json()["orders"][0]["id"]))
    assert found is not None
    days_ago(db_session, found, 3)
    assert seen(client, found)["expected_now"] is None  # one day on the road, one day left
    days_ago(db_session, found, 1)
    tomorrow = today() + timedelta(days=1)
    assert seen(client, found)["expected_now"] == days(tomorrow, tomorrow)


def test_a_late_parcel_on_the_road_has_new_days_until_they_have_passed_too(
    client: TestClient, db_session: Session, order: Order
) -> None:
    days_ago(db_session, order, 4)
    send(db_session, order)
    tomorrow = today() + timedelta(days=1)
    assert seen(client, order)["expected_now"] == days(today(), tomorrow)

    now = datetime.now(UTC)
    db_session.refresh(order)
    new = arrival.expected_now(order, now + timedelta(days=1))
    assert new is not None and new.latest_date == tomorrow, "counted from the day it left"
    assert arrival.expected_now(order, now + timedelta(days=2)) is None
