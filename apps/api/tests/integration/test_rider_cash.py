# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Rider cash reconciliation (Nepal roadmap N6): cash collected at the door, then handed over.

An operational record only: COD money is settled in the ledger at delivery (ADR 0002)."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.delivery.models import CashHandover, DeliveryTask, TaskStatus
from app.modules.escrow.models import OrderStatus
from app.modules.users.models import User, UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, buy, named, shop  # noqa: F401

API = "/api/v1"


def deliveries(
    session: Session, shop: dict[str, Any], rider: User, *runs: tuple[TaskStatus, int]
) -> None:
    """One order and one delivery attempt per (status, cash collected) pair (setup only)."""
    buyer = named(session, f"Buyer {rider.email}")
    for status, cash in runs:
        order = buy(session, shop, buyer, status=OrderStatus.COMPLETED)
        session.add(
            DeliveryTask(
                order_id=order.id,
                rider_id=rider.id,
                attempt_no=1,
                status=status,
                cod_collected_paisa=cash,
            )
        )
    session.commit()


@pytest.fixture
def riders(db_session: Session, shop: dict[str, Any]) -> dict[str, User]:
    ram = make_user(db_session, UserRole.RIDER, email="ram.rider@example.com")
    hari = make_user(db_session, UserRole.RIDER, email="hari.rider@example.com")
    ram.full_name, hari.full_name = "Ram", "Hari"
    deliveries(
        db_session,
        shop,
        ram,
        (TaskStatus.DELIVERED, 200_000),
        (TaskStatus.DELIVERED, 150_000),
        (TaskStatus.FAILED, 0),
    )
    deliveries(db_session, shop, hari, (TaskStatus.DELIVERED, 2_100_000))
    return {"ram": ram, "hari": hari}


@pytest.fixture
def admin(db_session: Session) -> User:
    return make_user(db_session, UserRole.ADMIN, email="boss@example.com")


def hand_over(
    client: TestClient, rider: User, amount: int, key: str = "handover-0001", note: str = ""
) -> Any:
    return client.post(
        f"{API}/admin/rider-cash/{rider.id}/handovers",
        json={"amount_paisa": amount, "note": note},
        headers={**csrf_headers(client), "Idempotency-Key": key},
    )


def test_cash_in_hand_is_collected_cash_minus_handovers(
    riders: dict[str, User], admin: User, as_user: Callable[[User], TestClient]
) -> None:
    boss = as_user(admin)
    assert hand_over(boss, riders["ram"], 100_000, note="Evening drop").status_code == 201

    body = as_user(riders["ram"]).get(f"{API}/rider/cash").json()

    assert body["collected_paisa"] == 350_000
    assert body["handed_over_paisa"] == 100_000
    assert body["cash_in_hand_paisa"] == 250_000
    assert [(h["amount_paisa"], h["note"]) for h in body["handovers"]] == [
        (100_000, "Evening drop")
    ]


def test_admins_see_every_rider_and_who_carries_too_much(
    riders: dict[str, User], admin: User, as_user: Callable[[User], TestClient]
) -> None:
    rows = as_user(admin).get(f"{API}/admin/rider-cash").json()

    by_name = {r["name"]: r for r in rows}
    assert by_name["Ram"]["cash_in_hand_paisa"] == 350_000
    assert by_name["Ram"]["over_limit"] is False
    assert by_name["Hari"]["cash_in_hand_paisa"] == 2_100_000
    assert by_name["Hari"]["over_limit"] is True  # more than Rs. 20,000
    assert [r["name"] for r in rows][:1] == ["Hari"]  # most cash first


def test_a_handover_larger_than_the_cash_in_hand_is_refused(
    db_session: Session,
    riders: dict[str, User],
    admin: User,
    as_user: Callable[[User], TestClient],
) -> None:
    r = hand_over(as_user(admin), riders["ram"], 350_001)

    assert r.status_code == 409
    assert r.json()["code"] == "handover_exceeds_cash"
    assert db_session.scalar(select(func.count()).select_from(CashHandover)) == 0


def test_the_same_idempotency_key_records_once(
    db_session: Session,
    riders: dict[str, User],
    admin: User,
    as_user: Callable[[User], TestClient],
) -> None:
    boss = as_user(admin)

    first = hand_over(boss, riders["ram"], 50_000, key="double-click-1")
    second = hand_over(boss, riders["ram"], 50_000, key="double-click-1")

    assert (first.status_code, second.status_code) == (201, 201)
    assert first.json()["id"] == second.json()["id"]
    assert db_session.scalar(select(func.count()).select_from(CashHandover)) == 1


@pytest.mark.parametrize("amount", [0, -100])
def test_a_handover_must_be_positive(
    amount: int, riders: dict[str, User], admin: User, as_user: Callable[[User], TestClient]
) -> None:
    assert hand_over(as_user(admin), riders["ram"], amount).status_code == 422


def test_only_riders_have_a_cash_balance(
    db_session: Session, riders: dict[str, User], admin: User, as_user: Callable[[User], TestClient]
) -> None:
    buyer = named(db_session, "Not A Rider")

    assert hand_over(as_user(admin), buyer, 1_000).status_code == 404
    assert as_user(buyer).get(f"{API}/rider/cash").status_code == 403
    assert as_user(riders["ram"]).get(f"{API}/admin/rider-cash").status_code == 403


def test_riders_see_only_their_own_cash(
    riders: dict[str, User], as_user: Callable[[User], TestClient]
) -> None:
    assert as_user(riders["hari"]).get(f"{API}/rider/cash").json()["cash_in_hand_paisa"] == (
        2_100_000
    )


def test_handovers_are_in_the_audit_log(
    riders: dict[str, User], admin: User, as_user: Callable[[User], TestClient]
) -> None:
    boss = as_user(admin)
    hand_over(boss, riders["ram"], 75_000)

    items = boss.get(f"{API}/admin/audit-log", params={"entity_type": "rider"}).json()["items"]

    assert [(e["action"], e["entity_id"]) for e in items] == [
        ("cash_handover", str(riders["ram"].id))
    ]
