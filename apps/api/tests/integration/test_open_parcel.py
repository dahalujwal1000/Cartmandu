# ruff: noqa: F811 (fixtures shared from test_delivery)
"""The buyer opens the parcel with the rider and gives the code only if it is right (ADR 0044)."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.delivery.models import FailureReason
from app.modules.escrow import service as escrow_service
from app.modules.escrow.models import PROBLEM_AT_DOOR, ActorRole, LedgerAccount, OrderStatus
from app.modules.orders import unsent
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
)
from tests.integration.test_order_page_code import (  # noqa: F401 (fixtures)
    arrive,
    code_on_page,
    open_code,
    shipped,
)

WRONG = {"problem": "wrong_item", "note": "I ordered a kettle, this is a lamp"}


def report(buyer: TestClient, order_id: str, body: dict[str, Any] | None = None) -> Any:
    return buyer.post(f"{API}/orders/{order_id}/door-problem", json=body or WRONG, headers=h(buyer))


def take_back(rider: TestClient, task_id: str, **body: Any) -> Any:
    payload = {"reason": "problem_found", **body}
    return rider.post(f"{API}/rider/tasks/{task_id}/failed", json=payload, headers=h(rider))


@pytest.fixture
def at_door(world: dict[str, Any], code_on_page: None) -> dict[str, Any]:
    """An order whose rider is at the door, in a shop that shows the code on the order page."""
    order_id = shipped(world)
    return {**world, "order": order_id, "task": arrive(world)}


def test_the_reason_code_is_the_one_the_order_history_is_searched_for() -> None:
    assert FailureReason.PROBLEM_FOUND.value == PROBLEM_AT_DOOR


class TestTheBuyerFindsAProblem:
    def test_the_code_stops_working_and_the_rider_is_told_why(
        self, at_door: dict[str, Any]
    ) -> None:
        code = open_code(at_door["buyer"], at_door["order"]).json()["code"]

        answer = report(at_door["buyer"], at_door["order"])

        assert answer.status_code == 200, answer.text
        found = answer.json()["door_problem"]
        assert (found["problem"], found["note"]) == (WRONG["problem"], WRONG["note"])
        assert found["given_back"] is False
        assert open_code(at_door["buyer"], at_door["order"]).json()["code"] == "door_problem"
        refused = verify(at_door["rider"], at_door["task"]["id"], code, cash=True)
        assert (refused.status_code, refused.json()["code"]) == (409, "door_problem")
        seen = only_task(at_door["rider"])
        assert (seen["problem"], seen["problem_note"]) == (WRONG["problem"], WRONG["note"])
        assert status(at_door, at_door["order"]) == "DELIVERED_AWAITING_OTP"

    def test_a_refused_code_costs_no_attempt(self, at_door: dict[str, Any]) -> None:
        report(at_door["buyer"], at_door["order"])
        for _ in range(3):
            verify(at_door["rider"], at_door["task"]["id"], "000000", cash=True)
        assert only_task(at_door["rider"])["otp"]["attempts_left"] == 5

    def test_the_rider_cannot_ask_for_a_new_code_either(self, at_door: dict[str, Any]) -> None:
        report(at_door["buyer"], at_door["order"])
        r = at_door["rider"].post(
            f"{API}/rider/tasks/{at_door['task']['id']}/resend-otp", headers=h(at_door["rider"])
        )
        assert (r.status_code, r.json()["code"]) == (409, "door_problem")

    def test_the_buyer_may_still_say_that_it_is_fine(self, at_door: dict[str, Any]) -> None:
        report(at_door["buyer"], at_door["order"])

        r = at_door["buyer"].delete(
            f"{API}/orders/{at_door['order']}/door-problem", headers=h(at_door["buyer"])
        )

        assert r.status_code == 200 and r.json()["door_problem"] is None
        code = open_code(at_door["buyer"], at_door["order"]).json()["code"]
        assert verify(at_door["rider"], at_door["task"]["id"], code, cash=True).status_code == 200
        assert status(at_door, at_door["order"]) == "COMPLETED"

    def test_saying_it_again_corrects_what_is_wrong(self, at_door: dict[str, Any]) -> None:
        report(at_door["buyer"], at_door["order"])
        again = report(at_door["buyer"], at_door["order"], {"problem": "damaged"})
        assert again.json()["door_problem"]["problem"] == "damaged"
        assert again.json()["door_problem"]["note"] is None


class TestTheParcelGoesBack:
    def test_the_seller_reads_why_and_sends_the_right_one(self, at_door: dict[str, Any]) -> None:
        report(at_door["buyer"], at_door["order"])

        # The rider need not know the buyer's reason: it is already recorded.
        r = take_back(at_door["rider"], at_door["task"]["id"], reason="refused")

        assert r.status_code == 200, r.text
        order = at_door["buyer"].get(f"{API}/orders/{at_door['order']}").json()
        assert order["status"] == "FAILED_DELIVERY"
        assert order["door_problem"]["given_back"] is True
        assert order["events"][-1]["reason"] == "problem_found: wrong_item"
        mine = at_door["seller"].get(f"{API}/seller/orders?view=failed_delivery").json()["items"]
        assert mine[0]["door_problem"]["note"] == WRONG["note"]
        assert mine[0]["can_ship"] and mine[0]["can_cancel"]
        assert ship(at_door["seller"], at_door["order"], key="ship-again-1").status_code == 200
        assert arrive(at_door)["problem"] is None
        assert open_code(at_door["buyer"], at_door["order"]).status_code == 200

    def test_the_rider_records_it_for_a_buyer_without_the_page(
        self, at_door: dict[str, Any]
    ) -> None:
        missing = take_back(at_door["rider"], at_door["task"]["id"])
        assert missing.status_code == 422

        r = take_back(at_door["rider"], at_door["task"]["id"], problem="damaged", note="Lid broken")

        assert r.status_code == 200, r.text
        order = at_door["buyer"].get(f"{API}/orders/{at_door['order']}").json()
        assert order["door_problem"]["problem"] == "damaged"
        assert order["door_problem"]["note"] is None  # the rider's words are not the buyer's
        assert order["events"][-1]["reason"] == "problem_found: damaged"

    def test_nothing_was_opened_before_the_rider_arrived(self, world: dict[str, Any]) -> None:
        shipped(world)
        task = only_task(world["rider"])
        r = take_back(world["rider"], task["id"], problem="damaged")
        assert (r.status_code, r.json()["code"]) == (409, "delivery_not_arrived")

    def test_unsent_again_the_order_ends_and_no_money_stays(
        self, at_door: dict[str, Any], db_session: Session
    ) -> None:
        report(at_door["buyer"], at_door["order"])
        take_back(at_door["rider"], at_door["task"]["id"])

        unsent.sweep(db_session, datetime.now(UTC) + timedelta(days=6))

        assert status(at_door, at_door["order"]) == "CANCELLED"
        held = escrow_service.balances(db_session, uuid.UUID(at_door["order"]))
        assert held[LedgerAccount.ESCROW] == 0

    def test_both_sides_hear_that_it_went_back(self, at_door: dict[str, Any]) -> None:
        report(at_door["buyer"], at_door["order"])
        take_back(at_door["rider"], at_door["task"]["id"])
        kinds = [n["kind"] for n in at_door["seller"].get(f"{API}/notifications").json()["items"]]
        assert "seller.parcel_given_back" in kinds and "seller.delivery_failed" not in kinds


class TestWhoAndWhen:
    def test_only_at_the_door(self, world: dict[str, Any], code_on_page: None) -> None:
        order_id = shipped(world)
        early = report(world["buyer"], order_id)
        assert (early.status_code, early.json()["code"]) == (409, "not_at_the_door")

    def test_never_someone_elses_order(
        self, app: FastAPI, clients: list[TestClient], at_door: dict[str, Any]
    ) -> None:
        stranger = new_client(app, clients)
        assert report(stranger, at_door["order"]).status_code == 404
        gone = stranger.delete(f"{API}/orders/{at_door['order']}/door-problem", headers=h(stranger))
        assert gone.status_code == 404

    def test_not_once_the_parcel_is_taken(self, at_door: dict[str, Any]) -> None:
        code = open_code(at_door["buyer"], at_door["order"]).json()["code"]
        verify(at_door["rider"], at_door["task"]["id"], code, cash=True)
        late = report(at_door["buyer"], at_door["order"])
        assert (late.status_code, late.json()["code"]) == (409, "not_at_the_door")


class TestWhoseFaultItIs:
    def test_the_shop_answers_for_it_and_the_buyer_does_not(
        self, at_door: dict[str, Any], db_session: Session
    ) -> None:
        report(at_door["buyer"], at_door["order"])
        take_back(at_door["rider"], at_door["task"]["id"])
        order = escrow_service.get_order(db_session, uuid.UUID(at_door["order"]))
        assert order is not None

        # A parcel that was wrong does not make its buyer look risky (docs/ml/cod-risk.md) ...
        completed, failed = escrow_service.delivery_history(
            db_session, buyer_id=order.buyer_id, phone="9800000033"
        )
        assert (completed, failed) == (0, 0)

        # ... and it counts in the shop's record once the order has ended (ADR 0043).
        escrow_service.transition(
            db_session,
            order.id,
            OrderStatus.CANCELLED,
            actor=escrow_service.Actor(ActorRole.SELLER, order.seller_id),
            idempotency_key="end-it-1",
        )
        slug = at_door["buyer"].get(f"{API}/products/{order.items[0].product_slug}").json()
        shop = slug["variants"][0]["offers"][0]["seller_slug"]
        from app.modules.shops import service as shops_service

        assert shops_service.shop(db_session, shop).record is None  # too few orders to show
        record = shops_service.records(db_session, [order.seller_id])[order.seller_id]
        assert (record.orders, record.returned, record.good) == (1, 1, 0)
