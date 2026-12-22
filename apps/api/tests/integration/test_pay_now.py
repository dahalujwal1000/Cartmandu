# ruff: noqa: F811 (fixtures shared from test_payments)
"""Paying later for an order that still waits for its payment (ADR 0009, amended 2026-12-22)."""

import uuid
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.payments.gateways import ESEWA_FORM_URL
from app.modules.payments.http import HttpResponse
from app.modules.payments.models import PaymentStatus
from tests.integration.test_orders import (  # noqa: F401 (fixtures)
    _place_with_deposit,
    _two_items,
    high_risk,
)
from tests.integration.test_payments import (  # noqa: F401 (fixtures)
    API,
    FakeProviders,
    _fresh_settings,
    checkout,
    esewa_status,
    headers,
    khalti_started,
    mock_esewa,
    offers,
    only_payment,
    pay_result,
    providers,
    statuses,
    use,
)


def pay(client: TestClient, order_id: str) -> Any:
    return client.post(f"{API}/orders/{order_id}/pay", headers=headers(client))


def order(client: TestClient, order_id: str) -> dict[str, Any]:
    found = client.get(f"{API}/orders/{order_id}").json()
    assert isinstance(found, dict)
    return found


@pytest.mark.usefixtures("mock_esewa")
class TestAnUnpaidOrder:
    def test_says_what_to_pay_and_until_when(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        until = only_payment(db_session).created_at + timedelta(minutes=30)

        listed = client.get(f"{API}/orders").json()["items"]

        assert len(listed) == 2
        for found in (*listed, order(client, body["orders"][0]["id"])):
            due = found["payment_due"]
            # One payment covers both orders, so both ask for the whole amount.
            assert (due["amount_paisa"], due["method"]) == (body["total_paisa"], "esewa")
            assert due["pay_by"] == until.isoformat().replace("+00:00", "Z")

    def test_can_still_be_paid(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()

        r = pay(client, body["orders"][1]["id"])

        assert r.status_code == 200, r.text
        assert r.json() == body["payment"]  # the same payment, not a second one
        pay_result(client, only_payment(db_session), "success")
        assert statuses(client, body) == {"PAID_HELD"}

    def test_does_not_get_more_time_by_trying_again(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        first = checkout(client, offers, "esewa").json()["orders"][0]["id"]
        before = order(client, first)["payment_due"]

        pay(client, first)

        assert order(client, first)["payment_due"] == before


@pytest.mark.usefixtures("mock_esewa", "high_risk")
def test_a_cash_order_waiting_for_its_deposit_asks_for_the_deposit(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    _two_items(client, offers)
    first = _place_with_deposit(client).json()["orders"][0]["id"]

    due = order(client, first)["payment_due"]

    assert (due["amount_paisa"], due["method"]) == (71_000, "esewa")  # both orders' deposits
    assert pay(client, first).status_code == 200


@pytest.mark.usefixtures("mock_esewa")
class TestNothingToPay:
    def refused(self, client: TestClient, order_id: str) -> None:
        assert order(client, order_id)["payment_due"] is None
        r = pay(client, order_id)
        assert (r.status_code, r.json()["code"]) == (409, "payment_not_open")

    def test_once_it_is_paid(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        first = checkout(client, offers, "esewa").json()["orders"][0]["id"]
        pay_result(client, only_payment(db_session), "success")

        self.refused(client, first)

    def test_once_the_time_is_over(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        payment = only_payment(db_session)
        payment.created_at -= timedelta(minutes=31)
        db_session.commit()

        self.refused(client, body["orders"][0]["id"])
        assert statuses(client, body) == {"PAYMENT_PENDING"}  # only the sweep cancels

    def test_while_the_payment_method_is_switched_off(
        self,
        client: TestClient,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
    ) -> None:
        first = checkout(client, offers, "esewa").json()["orders"][0]["id"]
        use(monkeypatch, ESEWA_MODE="off")

        self.refused(client, first)

    def test_for_cash_on_delivery(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        self.refused(client, checkout(client, offers, "cod").json()["orders"][0]["id"])

    def test_for_somebody_else(
        self, app: FastAPI, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        first = checkout(client, offers, "esewa").json()["orders"][0]["id"]

        r = pay(TestClient(app), first)

        assert (r.status_code, r.json()["code"]) == (404, "order_not_found")


class TestAskingTheProviderFirst:
    """A buyer who paid but never came back must not be sent to pay a second time."""

    def test_money_already_there_is_not_asked_for_twice(
        self,
        client: TestClient,
        db_session: Session,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        use(monkeypatch, ESEWA_MODE="sandbox")
        body = checkout(client, offers, "esewa").json()
        providers.esewa = esewa_status("COMPLETE", body["total_paisa"] / 100)

        r = pay(client, body["orders"][0]["id"])

        payment = only_payment(db_session)
        result_page = f"http://localhost:5173/checkout/payment/{payment.id}"
        assert r.json() == {"url": result_page, "form_fields": {}}
        # That page confirms the payment, as if the buyer had come straight back from eSewa.
        client.post(f"{API}/payments/{payment.id}/confirm", json={"params": {}})
        assert statuses(client, body) == {"PAID_HELD"}

    def test_an_unpaid_esewa_page_is_started_again(
        self,
        client: TestClient,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        use(monkeypatch, ESEWA_MODE="sandbox")
        body = checkout(client, offers, "esewa").json()

        redirect = pay(client, body["orders"][0]["id"]).json()

        first = body["payment"]["form_fields"]["transaction_uuid"]
        assert redirect["url"] == ESEWA_FORM_URL
        assert redirect["form_fields"]["transaction_uuid"] == f"{first}-2"

    @pytest.mark.parametrize(("answer", "pages"), [("Pending", 1), ("User canceled", 2)])
    def test_a_khalti_page_is_used_again_unless_it_was_cancelled(
        self,
        answer: str,
        pages: int,
        client: TestClient,
        db_session: Session,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        use(monkeypatch, KHALTI_MODE="sandbox", KHALTI_SECRET_KEY="sandbox-key-for-tests")
        providers.khalti = khalti_started
        body = checkout(client, offers, "khalti").json()
        providers.khalti = lambda m, u, b: (
            khalti_started(m, u, b)
            if u.endswith("/initiate/")
            else HttpResponse(200, {"pidx": "PIDX-1", "status": answer})
        )

        r = pay(client, body["orders"][0]["id"])

        assert r.status_code == 200, r.text
        assert sum(1 for c in providers.calls if c[1].endswith("/initiate/")) == pages
        assert only_payment(db_session).status is PaymentStatus.INITIATED
        assert statuses(client, body) == {"PAYMENT_PENDING"}

    def test_an_unreachable_provider_changes_nothing(
        self,
        client: TestClient,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        use(monkeypatch, ESEWA_MODE="sandbox")
        body = checkout(client, offers, "esewa").json()
        providers.down = True

        r = pay(client, body["orders"][0]["id"])

        assert (r.status_code, r.json()["code"]) == (503, "payment_gateway_unavailable")
        assert statuses(client, body) == {"PAYMENT_PENDING"}
