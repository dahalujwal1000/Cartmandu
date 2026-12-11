# ruff: noqa: F811 (fixtures shared from test_payments)
"""Fonepay QR and ConnectIPS (Nepal roadmap N5): mock gateways only, the same escrow flow."""

import uuid
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow_service
from app.modules.escrow.models import LedgerAccount
from tests.integration.test_orders import ADDRESS
from tests.integration.test_payments import (  # noqa: F401 (fixtures)
    _fresh_settings,
    checkout,
    headers,
    offers,
    only_payment,
    statuses,
    use,
)

API = "/api/v1"
NEW_METHODS = ("fonepay", "connectips")


def options(client: TestClient, offers: dict[str, uuid.UUID]) -> dict[str, Any]:
    client.post(
        f"{API}/cart/items",
        json={"offer_id": str(offers["O1"]), "quantity": 1},
        headers=headers(client),
    )
    r = client.post(f"{API}/checkout/quote", json={"address": ADDRESS}, headers=headers(client))
    assert r.status_code == 200, r.text
    return {o["method"]: o for o in r.json()["payment_options"]}


def test_both_methods_are_off_unless_switched_on(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    found = options(client, offers)

    for method in NEW_METHODS:
        assert (found[method]["available"], found[method]["reason"]) == (False, "coming_soon")


def test_switched_on_methods_are_offered(
    client: TestClient, offers: dict[str, uuid.UUID], monkeypatch: pytest.MonkeyPatch
) -> None:
    use(monkeypatch, FONEPAY_MODE="mock", CONNECTIPS_MODE="mock")

    found = options(client, offers)

    assert [m for m, o in found.items() if o["available"]] == ["cod", "fonepay", "connectips"]


@pytest.mark.parametrize("method", NEW_METHODS)
def test_a_mock_payment_holds_the_money_in_escrow(
    method: str,
    client: TestClient,
    db_session: Session,
    offers: dict[str, uuid.UUID],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    use(monkeypatch, FONEPAY_MODE="mock", CONNECTIPS_MODE="mock")

    body = checkout(client, offers, method).json()
    url = urlparse(body["payment"]["url"])
    assert url.path == "/pay/mock"
    assert parse_qs(url.query)["method"] == [method]
    payment = only_payment(db_session)
    assert payment.gateway == method

    r = client.post(
        f"{API}/payments/{payment.id}/confirm",
        json={"params": {"status": "success", "ref": f"MOCK-{method.upper()}-1"}},
    )

    assert r.status_code == 200, r.text
    assert (r.json()["method"], r.json()["status"]) == (method, "completed")
    assert statuses(client, body) == {"PAID_HELD"}
    for order in body["orders"]:
        held = escrow_service.balances(db_session, uuid.UUID(order["id"]))
        assert held[LedgerAccount.ESCROW] == order["total_paisa"]


@pytest.mark.parametrize("method", NEW_METHODS)
def test_a_failed_payment_cancels_the_orders(
    method: str,
    client: TestClient,
    db_session: Session,
    offers: dict[str, uuid.UUID],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    use(monkeypatch, FONEPAY_MODE="mock", CONNECTIPS_MODE="mock")
    body = checkout(client, offers, method).json()
    payment = only_payment(db_session)

    r = client.post(f"{API}/payments/{payment.id}/confirm", json={"params": {"status": "failure"}})

    assert r.json()["status"] == "failed"
    assert statuses(client, body) == {"CANCELLED"}


class TestFonepayQr:
    def test_the_qr_is_an_svg_of_the_mock_payment_page(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        use(monkeypatch, FONEPAY_MODE="mock")
        checkout(client, offers, "fonepay")
        payment = only_payment(db_session)

        r = client.get(f"{API}/payments/{payment.id}/qr")

        assert r.status_code == 200, r.text
        assert r.headers["content-type"].startswith("image/svg+xml")
        assert r.headers["cache-control"] == "no-store"
        assert r.text.lstrip().startswith(("<?xml", "<svg"))
        assert "<script" not in r.text

    def test_only_the_payments_own_buyer_gets_the_qr(
        self,
        app: FastAPI,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        use(monkeypatch, FONEPAY_MODE="mock")
        checkout(client, offers, "fonepay")
        payment = only_payment(db_session)

        with TestClient(app) as stranger:
            r = stranger.get(f"{API}/payments/{payment.id}/qr")

        assert r.status_code == 404

    def test_other_methods_have_no_qr(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        use(monkeypatch, CONNECTIPS_MODE="mock")
        checkout(client, offers, "connectips")
        payment = only_payment(db_session)

        assert client.get(f"{API}/payments/{payment.id}/qr").status_code == 404


def test_mock_modes_are_refused_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import Settings

    with pytest.raises(ValueError, match="mock payment adapters"):
        Settings(
            app_env="production",
            jwt_secret="x" * 40,
            cookie_secure=True,
            fonepay_mode="mock",
        )
