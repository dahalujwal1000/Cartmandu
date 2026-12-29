# ruff: noqa: F811 (fixtures are shared from test_delivery)
"""Pickup points (Nepal roadmap N13): collect a parcel from a point for a lower delivery fee."""

import uuid
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.admin.models import AuditLog
from app.modules.notifications.models import Notification
from app.modules.users.models import UserRole
from tests.factories.users import make_user
from tests.integration.test_delivery import (  # noqa: F401
    ADDRESS,
    API,
    FakeSender,
    at_door,
    catalogue,
    clients,
    codes,
    h,
    new_client,
    only_task,
    outbox,
    ship,
    verify,
    world,
)

POINTS = [
    {
        "name": "Lakeside Pickup Counter",
        "district": "Kaski",
        "address": "Lakeside Road 6, Pokhara",
        "opening_hours": "Sun-Fri 9:00-18:00",
        "phone": "9800000101",
    },
    {
        "name": "Baneshwor Pickup Counter",
        "district": "Kathmandu",
        "address": "New Baneshwor Chowk",
        "opening_hours": "Daily 8:00-19:00",
        "phone": "9800000102",
    },
    {
        "name": "Asan Pickup Counter",
        "district": "Kathmandu",
        "address": "Asan Tole, near the temple",
        "opening_hours": "Daily 8:00-19:00",
        "phone": "9800000103",
    },
]


@pytest.fixture
def admin(app: FastAPI, clients: list[TestClient], db_session: Session) -> TestClient:
    return new_client(app, clients, make_user(db_session, UserRole.ADMIN))


@pytest.fixture
def points(admin: TestClient) -> list[dict[str, Any]]:
    made = []
    for body in POINTS:
        r = admin.post(f"{API}/admin/pickup-points", json=body, headers=h(admin))
        assert r.status_code == 201, r.text
        made.append(r.json())
    return made


def add(buyer: TestClient, offer_id: uuid.UUID) -> None:
    r = buyer.post(
        f"{API}/cart/items", json={"offer_id": str(offer_id), "quantity": 1}, headers=h(buyer)
    )
    assert r.status_code == 201, r.text


def quote(buyer: TestClient, pickup: str | None = None) -> Any:
    body: dict[str, Any] = {"address": ADDRESS}
    if pickup:
        body["pickup_point_id"] = pickup
    return buyer.post(f"{API}/checkout/quote", json=body, headers=h(buyer))


def place(buyer: TestClient, pickup: str) -> dict[str, Any]:
    q = quote(buyer, pickup).json()
    r = buyer.post(
        f"{API}/checkout",
        json={
            "address": ADDRESS,
            "pickup_point_id": pickup,
            "payment_method": "cod",
            "expected_total_paisa": q["total_paisa"],
        },
        headers=h(buyer, str(uuid.uuid4())),
    )
    assert r.status_code == 201, r.text
    order: dict[str, Any] = r.json()["orders"][0]
    return order


def test_points_in_the_buyers_district_come_first_and_inactive_ones_are_hidden(
    client: TestClient, admin: TestClient, points: list[dict[str, Any]]
) -> None:
    lakeside, baneshwor, asan = points
    r = admin.patch(
        f"{API}/admin/pickup-points/{baneshwor['id']}", json={"is_active": False}, headers=h(admin)
    )
    assert r.status_code == 200, r.text

    listed = client.get(f"{API}/pickup-points", params={"district": "Kaski"}).json()
    in_kathmandu = client.get(f"{API}/pickup-points", params={"district": "Kathmandu"}).json()

    assert [p["name"] for p in listed["items"]] == [lakeside["name"], asan["name"]]
    # A point outside the buyer's district is still offered, just after theirs.
    assert [p["name"] for p in in_kathmandu["items"]] == [asan["name"], lakeside["name"]]
    assert listed["discount_paisa"] == get_settings().pickup_discount_paisa == 5_000


def test_pickup_lowers_each_parcels_fee_and_nothing_else(
    world: dict[str, Any], points: list[dict[str, Any]]
) -> None:
    buyer = world["buyer"]
    add(buyer, world["offers"]["O1"])  # SA charges a delivery fee
    add(buyer, world["offers"]["O2"])  # SB delivers free: nothing to lower
    home = quote(buyer).json()

    collect = quote(buyer, points[2]["id"]).json()

    fees = {s["seller_name"]: s["delivery_fee_paisa"] for s in home["shipments"]}
    lowered = {s["seller_name"]: s["delivery_fee_paisa"] for s in collect["shipments"]}
    assert {k: fees[k] - lowered[k] for k in fees} == {k: min(5_000, v) for k, v in fees.items()}
    assert collect["subtotal_paisa"] == home["subtotal_paisa"]
    assert collect["total_paisa"] == home["total_paisa"] - 5_000
    assert collect["address"]["pickup_point"]["name"] == "Asan Pickup Counter"
    assert home["address"]["pickup_point"] is None


@pytest.mark.parametrize("which", ["inactive", "unknown"])
def test_an_unavailable_point_is_refused(
    which: str, world: dict[str, Any], admin: TestClient, points: list[dict[str, Any]]
) -> None:
    point = points[0]["id"] if which == "inactive" else str(uuid.uuid4())
    admin.patch(
        f"{API}/admin/pickup-points/{points[0]['id']}", json={"is_active": False}, headers=h(admin)
    )
    add(world["buyer"], world["offers"]["O1"])

    r = quote(world["buyer"], point)

    assert r.status_code == 422
    assert r.json()["code"] == "pickup_point_unavailable"


def test_the_rider_takes_it_to_the_point_and_the_code_flow_is_unchanged(
    world: dict[str, Any], points: list[dict[str, Any]], outbox: FakeSender, db_session: Session
) -> None:
    add(world["buyer"], world["offers"]["O1"])
    order = place(world["buyer"], points[2]["id"])
    assert (
        world["buyer"].get(f"{API}/orders/{order['id']}").json()["address"]["pickup_point"]["name"]
        == "Asan Pickup Counter"
    )
    assert ship(world["seller"], order["id"]).status_code == 200

    task = only_task(world["rider"])
    assert task["address"]["pickup_point"]["address"] == "Asan Tole, near the temple"
    r = world["rider"].post(f"{API}/rider/tasks/{task['id']}/arrived", headers=h(world["rider"]))
    assert r.status_code == 200, r.text

    # Parcel at the point: the buyer is told by SMS, and the code is still the delivery code.
    ready = db_session.scalars(
        select(Notification).where(
            Notification.order_id == uuid.UUID(order["id"]),
            Notification.kind == "buyer.pickup_ready",
        )
    ).all()
    assert len(ready) == 1 and ready[0].channel.value == "sms_stub"
    assert ready[0].payload["point"] == "Asan Pickup Counter"
    assert verify(world["rider"], task["id"], codes(outbox)[-1]).status_code == 200
    status = world["buyer"].get(f"{API}/orders/{order['id']}").json()["status"]
    assert status == "COMPLETED"  # same as a home delivery: escrow released


def test_a_home_delivery_sends_no_pickup_message(
    world: dict[str, Any], outbox: FakeSender, db_session: Session
) -> None:
    at_door(world, outbox)

    kinds = db_session.scalars(select(Notification.kind)).all()
    assert "buyer.pickup_ready" not in kinds


def test_only_admins_manage_points_and_changes_are_audited(
    app: FastAPI,
    clients: list[TestClient],
    db_session: Session,
    admin: TestClient,
    points: list[dict[str, Any]],
) -> None:
    buyer = new_client(app, clients, make_user(db_session, UserRole.BUYER))
    assert buyer.get(f"{API}/admin/pickup-points").status_code == 403
    assert (
        buyer.post(f"{API}/admin/pickup-points", json=POINTS[0], headers=h(buyer)).status_code
        == 403
    )
    admin.patch(
        f"{API}/admin/pickup-points/{points[0]['id']}",
        json={"opening_hours": "Sun-Fri 10:00-17:00"},
        headers=h(admin),
    )

    listed = admin.get(f"{API}/admin/pickup-points").json()
    actions = db_session.scalars(
        select(AuditLog.action).where(AuditLog.entity_type == "pickup_point")
    ).all()

    assert len(listed) == 3
    assert sorted(actions) == ["pickup_point_created"] * 3 + ["pickup_point_updated"]


def test_a_point_needs_a_known_district(admin: TestClient) -> None:
    r = admin.post(
        f"{API}/admin/pickup-points", json={**POINTS[0], "district": "Atlantis"}, headers=h(admin)
    )

    assert r.status_code == 422


def test_the_demo_points_cover_a_dozen_districts_and_reseeding_adds_nothing(
    db_session: Session,
) -> None:
    from app.modules.pickup import service as pickup_service

    created = pickup_service.seed_demo(db_session)
    again = pickup_service.seed_demo(db_session)

    listed = pickup_service.public_list(db_session, "Kaski").items
    assert created == len(listed) >= 10 and again == 0
    assert 10 <= len({p.district for p in listed}) <= 15
    assert listed[0].district == "Kaski"


def test_the_list_and_the_tracking_say_that_an_order_is_collected(
    app: FastAPI,
    clients: list[TestClient],
    world: dict[str, Any],
    points: list[dict[str, Any]],
) -> None:
    """Neither has the address, so without a word of its own both spoke of a rider at the door."""
    guest = new_client(app, clients)
    add(guest, world["offers"]["O1"])
    at_counter = place(guest, points[2]["id"])["number"]
    add(guest, world["offers"]["O2"])
    q = quote(guest).json()
    body = {"address": ADDRESS, "payment_method": "cod", "expected_total_paisa": q["total_paisa"]}
    r = guest.post(f"{API}/checkout", json=body, headers=h(guest, str(uuid.uuid4())))
    assert r.status_code == 201, r.text
    at_door_number = r.json()["orders"][0]["number"]

    listed = {o["number"]: o["pickup"] for o in guest.get(f"{API}/orders").json()["items"]}

    assert listed == {at_counter: True, at_door_number: False}
    for number, pickup in listed.items():
        found = guest.post(
            f"{API}/orders/lookup",
            json={"number": number, "phone": ADDRESS["phone"]},
            headers=h(guest),
        )
        assert found.json()["pickup"] is pickup
        # Which counter it is stays private: riders and shops can look too.
        assert "Asan" not in found.text


def test_the_receipt_says_where_it_was_collected(
    app: FastAPI, clients: list[TestClient], world: dict[str, Any], points: list[dict[str, Any]]
) -> None:
    guest = new_client(app, clients)
    add(guest, world["offers"]["O1"])
    order = place(guest, points[2]["id"])

    receipt = guest.get(f"{API}/orders/{order['id']}/receipt").json()

    assert receipt["pickup_point"] == "Asan Pickup Counter"
