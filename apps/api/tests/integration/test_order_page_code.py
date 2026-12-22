# ruff: noqa: F811 (fixtures shared from test_delivery)
"""The delivery code on the buyer's order page, for a shop that sends no SMS (ADR 0039)."""

import logging
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.delivery.models import DeliveryOtp
from app.modules.users.models import UserRole
from tests.factories.users import make_user
from tests.integration.test_delivery import (  # noqa: F401 (fixtures)
    API,
    catalogue,
    clients,
    h,
    new_client,
    only_task,
    place_cod,
    ship,
    status,
    verify,
    world,
    wrong,
)


@pytest.fixture
def code_on_page(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("OTP_SENDER", "order_page")
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


def shipped(w: dict[str, Any], buyer: TestClient | None = None) -> str:
    order = place_cod(buyer or w["buyer"], w["offers"]["O1"])
    assert ship(w["seller"], order["id"]).status_code == 200
    return str(order["id"])


def arrive(w: dict[str, Any]) -> dict[str, Any]:
    task = only_task(w["rider"])
    r = w["rider"].post(f"{API}/rider/tasks/{task['id']}/arrived", headers=h(w["rider"]))
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    return body


def open_code(buyer: TestClient, order_id: str) -> Any:
    return buyer.post(f"{API}/orders/{order_id}/delivery-code", headers=h(buyer))


def stored(session: Session, task_id: str) -> DeliveryOtp:
    return session.scalars(
        select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == uuid.UUID(task_id))
    ).one()


@pytest.mark.usefixtures("code_on_page")
class TestOnTheOrderPage:
    @pytest.mark.parametrize("signed_in", [False, True])
    def test_the_buyer_opens_the_code_and_the_rider_confirms_with_it(
        self,
        app: FastAPI,
        clients: list[TestClient],
        db_session: Session,
        world: dict[str, Any],
        signed_in: bool,
    ) -> None:
        user = make_user(db_session, UserRole.BUYER) if signed_in else None
        buyer = new_client(app, clients, user)
        order_id = shipped(world, buyer)
        task = arrive(world)
        assert task["otp"]["on_order_page"] is True

        order = buyer.get(f"{API}/orders/{order_id}").json()
        assert order["delivery_code_on_page"] is True
        assert "code" not in order  # the order itself never carries it
        opened = open_code(buyer, order_id)

        assert opened.status_code == 200, opened.text
        assert opened.headers["cache-control"] == "no-store"
        code = opened.json()["code"]
        assert len(code) == 6 and code.isdigit()
        assert opened.json()["expires_at"] == order["delivery_code_expires_at"]
        assert verify(world["rider"], task["id"], code).json()["status"] == "delivered"
        assert buyer.get(f"{API}/orders/{order_id}").json()["status"] == "COMPLETED"

    def test_opening_it_again_shows_the_same_code_and_costs_nothing(
        self, world: dict[str, Any]
    ) -> None:
        order_id = shipped(world)
        before = arrive(world)["otp"]

        first, second = (open_code(world["buyer"], order_id).json() for _ in range(2))

        assert first == second
        assert only_task(world["rider"])["otp"] == before  # tries, new codes and end time

    def test_wrong_tries_still_count_after_opening_it(self, world: dict[str, Any]) -> None:
        order_id = shipped(world)
        task = arrive(world)
        code = open_code(world["buyer"], order_id).json()["code"]
        assert verify(world["rider"], task["id"], wrong(code)).status_code == 400

        open_code(world["buyer"], order_id)

        assert only_task(world["rider"])["otp"]["attempts_left"] == 4

    def test_a_new_code_from_the_rider_replaces_the_old_one(self, world: dict[str, Any]) -> None:
        order_id = shipped(world)
        task = arrive(world)
        old = open_code(world["buyer"], order_id).json()["code"]
        path = f"{API}/rider/tasks/{task['id']}/resend-otp"
        assert world["rider"].post(path, headers=h(world["rider"])).status_code == 200

        new = open_code(world["buyer"], order_id).json()["code"]

        assert new != old
        assert verify(world["rider"], task["id"], old).json()["code"] == "otp_incorrect"
        assert verify(world["rider"], task["id"], new).status_code == 200

    def test_an_expired_code_is_not_shown(self, db_session: Session, world: dict[str, Any]) -> None:
        order_id = shipped(world)
        stored(db_session, arrive(world)["id"]).expires_at = datetime.now(UTC) - timedelta(
            seconds=1
        )
        db_session.commit()

        r = open_code(world["buyer"], order_id)

        assert r.status_code == 409 and r.json()["code"] == "delivery_code_not_ready"

    def test_there_is_no_code_before_the_rider_arrives_or_after_delivery(
        self, world: dict[str, Any]
    ) -> None:
        order_id = shipped(world)
        early = open_code(world["buyer"], order_id)
        assert early.status_code == 409 and early.json()["code"] == "delivery_code_not_ready"
        task = arrive(world)
        code = open_code(world["buyer"], order_id).json()["code"]
        assert verify(world["rider"], task["id"], code).status_code == 200

        assert open_code(world["buyer"], order_id).status_code == 409

    def test_nobody_else_can_open_it(
        self, app: FastAPI, clients: list[TestClient], db_session: Session, world: dict[str, Any]
    ) -> None:
        order_id = shipped(world)
        arrive(world)
        stranger = new_client(app, clients, make_user(db_session, UserRole.BUYER))

        for other in (stranger, new_client(app, clients), world["seller"], world["rider"]):
            r = open_code(other, order_id)
            assert r.status_code in (403, 404), r.text
            assert "expires_at" not in r.json()

    def test_only_a_hash_is_stored_and_the_code_is_never_logged(
        self, db_session: Session, world: dict[str, Any], caplog: pytest.LogCaptureFixture
    ) -> None:
        logger = logging.getLogger("app.delivery")
        caplog.handler.setLevel(logging.INFO)
        logger.addHandler(caplog.handler)
        logger.setLevel(logging.INFO)
        try:
            order_id = shipped(world)
            task = arrive(world)
            code = open_code(world["buyer"], order_id).json()["code"]
        finally:
            logger.removeHandler(caplog.handler)

        kept = stored(db_session, task["id"]).code_hash
        assert len(kept) == 64 and code not in kept
        assert "on the buyer's order page" in caplog.text
        assert code not in caplog.text


def test_where_codes_are_sent_another_way_the_page_has_none(world: dict[str, Any]) -> None:
    order_id = shipped(world)
    assert arrive(world)["otp"]["on_order_page"] is False

    order = world["buyer"].get(f"{API}/orders/{order_id}").json()

    assert order["delivery_code_on_page"] is False
    assert open_code(world["buyer"], order_id).json()["code"] == "delivery_code_not_ready"
    assert status(world, order_id) == "DELIVERED_AWAITING_OTP"
