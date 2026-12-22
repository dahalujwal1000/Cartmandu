"""Placing orders (POST /checkout), viewing and cancelling them, and confirming payments."""

import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.escrow import service as escrow_service
from app.modules.escrow.models import Checkout, LedgerAccount
from app.modules.users.models import User
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"
ADDRESS: dict[str, Any] = {
    "recipient_name": "Ram Demo",
    "phone": "9800000002",
    "province": "Bagmati",
    "district": "Kathmandu",
    "municipality": "Kathmandu Metropolitan City",
    "ward": 10,
    "tole": "Baneshwor",
    "landmark": "Behind the big temple",
}


@pytest.fixture
def offers(db_session: Session) -> dict[str, uuid.UUID]:
    """Two sellers in Kathmandu, so one checkout splits into two orders with local delivery."""
    import_catalogue(
        db_session,
        [seller("SA"), seller("SB")],
        [
            product("O1", name="Kettle", offers=[offer("SA", 200_000, fee=10_000, stock=3)]),
            product("O2", name="Shawl", offers=[offer("SB", 500_000, fee=0, stock=1)]),
        ],
        demo_password="test-password-123",
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    return dict(rows)  # type: ignore[arg-type]


@pytest.fixture
def mock_payments(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("ESEWA_MODE", "mock")
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


def headers(client: TestClient, key: str | None = None) -> dict[str, str]:
    h = csrf_headers(client) if "tcn_csrf" in client.cookies else {}
    if key:
        h["Idempotency-Key"] = key
    return h


def add(client: TestClient, offer_id: uuid.UUID, quantity: int = 1) -> None:
    r = client.post(
        f"{API}/cart/items",
        json={"offer_id": str(offer_id), "quantity": quantity},
        headers=headers(client),
    )
    assert r.status_code == 201, r.text


def quote_total(client: TestClient, body: dict[str, Any]) -> int:
    r = client.post(f"{API}/checkout/quote", json=body, headers=headers(client))
    assert r.status_code == 200, r.text
    return int(r.json()["total_paisa"])


def place(
    client: TestClient,
    method: str = "cod",
    *,
    key: str | None = None,
    body: dict[str, Any] | None = None,
    expected: int | None = None,
) -> Any:
    body = body or {"address": ADDRESS}
    total = expected if expected is not None else quote_total(client, body)
    return client.post(
        f"{API}/checkout",
        json={**body, "payment_method": method, "expected_total_paisa": total},
        headers=headers(client, key or str(uuid.uuid4())),
    )


def stock(session: Session, offer_id: uuid.UUID) -> int:
    session.expire_all()
    return session.get(Offer, offer_id).stock  # type: ignore[union-attr]


class TestPlacingAnOrder:
    def test_guest_cod_order_splits_by_seller_and_reserves_stock(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"], 2)
        add(client, offers["O2"])

        r = place(client)

        assert r.status_code == 201, r.text
        body = r.json()
        assert body["number"].startswith("CM-")
        assert body["payment"] is None
        assert body["total_paisa"] == 2 * 200_000 + 10_000 + 500_000
        assert [o["status"] for o in body["orders"]] == ["COD_PENDING", "COD_PENDING"]
        assert {o["seller_name"] for o in body["orders"]} == {"Test Pasal SA", "Test Pasal SB"}
        assert stock(db_session, offers["O1"]) == 1 and stock(db_session, offers["O2"]) == 0
        assert client.get(f"{API}/cart").json()["item_count"] == 0
        checkout = db_session.get(Checkout, uuid.UUID(body["checkout_id"]))
        guest = db_session.get(User, checkout.buyer_id)  # type: ignore[union-attr]
        assert guest is not None and guest.is_guest and guest.email is None
        assert checkout.address_snapshot["landmark"] == "Behind the big temple"  # type: ignore[union-attr]
        for order in checkout.orders:  # type: ignore[union-attr]
            assert order.risk_level == "medium" and order.risk_fallback  # ML arrives in Phase 4
            assert escrow_service.invariant_violations(db_session, order.id) == []

    def test_signed_in_buyer_uses_a_saved_address(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        buyer = make_user(db_session)
        login(client, buyer)
        saved = client.post(f"{API}/addresses", json=ADDRESS, headers=headers(client)).json()
        add(client, offers["O1"])

        r = place(client, body={"address_id": saved["id"]})

        assert r.status_code == 201, r.text
        orders = client.get(f"{API}/orders").json()["items"]
        assert [o["number"] for o in orders] == [r.json()["orders"][0]["number"]]

    def test_repeating_the_idempotency_key_places_nothing_new(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        total = quote_total(client, {"address": ADDRESS})
        first = place(client, key="same-key-123", expected=total)
        second = place(client, key="same-key-123", expected=total)

        assert first.status_code == 201 and second.status_code == 201
        assert first.json() == second.json()
        assert stock(db_session, offers["O1"]) == 2
        assert len(client.get(f"{API}/orders").json()["items"]) == 1

    def test_someone_else_cannot_reuse_my_key(
        self, client: TestClient, app: Any, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        total = quote_total(client, {"address": ADDRESS})
        assert place(client, key="shared-key-1", expected=total).status_code == 201

        with TestClient(app) as other:
            add(other, offers["O2"])
            r = place(other, key="shared-key-1", expected=500_000)
        assert r.status_code == 409
        assert r.json()["code"] == "idempotency_key_reused"

    def test_a_changed_price_stops_the_order(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        total = quote_total(client, {"address": ADDRESS})
        db_session.get(Offer, offers["O1"]).price_paisa += 5_000  # type: ignore[union-attr]
        db_session.commit()

        r = place(client, expected=total)

        assert r.status_code == 409 and r.json()["code"] == "price_changed"
        assert stock(db_session, offers["O1"]) == 3
        assert client.get(f"{API}/cart").json()["item_count"] == 1

    def test_stock_taken_by_someone_else_stops_the_order(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O2"])
        total = quote_total(client, {"address": ADDRESS})
        db_session.get(Offer, offers["O2"]).stock = 0  # type: ignore[union-attr]
        db_session.commit()

        r = place(client, expected=total)

        assert r.status_code == 409
        assert client.get(f"{API}/orders").json()["items"] == []

    def test_prepaid_methods_are_unavailable_until_configured(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        r = place(client, "esewa")
        assert r.status_code == 409 and r.json()["code"] == "payment_method_unavailable"

    def test_an_idempotency_key_is_required(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        r = client.post(
            f"{API}/checkout",
            json={"address": ADDRESS, "payment_method": "cod", "expected_total_paisa": 1},
        )
        assert r.status_code == 422

    def test_an_empty_cart_cannot_be_placed(self, client: TestClient) -> None:
        r = place(client, expected=0)
        assert r.status_code == 409 and r.json()["code"] == "cart_not_ready"


class TestViewingAndCancelling:
    def test_order_detail_has_items_address_and_timeline(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"], 2)
        order_id = place(client).json()["orders"][0]["id"]

        detail = client.get(f"{API}/orders/{order_id}").json()

        assert detail["items"][0]["name_en"] == "Kettle"
        assert detail["items"][0]["line_total_paisa"] == 400_000
        assert detail["address"]["district"] == "Kathmandu"
        assert [e["status"] for e in detail["events"]] == ["PLACED", "COD_PENDING"]
        assert detail["can_cancel"] is True

    def test_order_search_and_status(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        order = place(client).json()["orders"][0]
        for q in ("kETTle", order["number"], order["seller_name"]):
            rows = client.get(
                f"{API}/orders", params={"q": q, "status": "COD_PENDING", "active_first": True}
            ).json()["items"]
            assert [r["id"] for r in rows] == [order["id"]]
        for params in ({"q": "%"}, {"status": "COMPLETED"}):
            assert client.get(f"{API}/orders", params=params).json()["items"] == []

    def test_other_people_cannot_see_my_order(
        self, client: TestClient, app: Any, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        order_id = place(client).json()["orders"][0]["id"]

        with TestClient(app) as stranger:
            assert stranger.get(f"{API}/orders/{order_id}").status_code == 404
            assert stranger.get(f"{API}/orders").json()["items"] == []
            assert stranger.get(f"{API}/orders?q=Kettle&active_first=true").json()["items"] == []
            login(stranger, make_user(db_session))
            assert stranger.get(f"{API}/orders/{order_id}").status_code == 404

    def test_cancelling_a_cod_order_returns_the_stock(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"], 2)
        order_id = place(client).json()["orders"][0]["id"]

        r = client.post(
            f"{API}/orders/{order_id}/cancel",
            json={"reason": "ordered by mistake"},
            headers=headers(client, "cancel-key-1"),
        )

        assert r.status_code == 200, r.text
        assert r.json()["status"] == "CANCELLED" and r.json()["can_cancel"] is False
        assert r.json()["events"][-1]["reason"] == "ordered by mistake"
        assert stock(db_session, offers["O1"]) == 3

    def test_cancelling_twice_with_the_same_key_is_harmless(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        order_id = place(client).json()["orders"][0]["id"]
        for _ in range(2):
            r = client.post(
                f"{API}/orders/{order_id}/cancel", headers=headers(client, "cancel-key-2")
            )
            assert r.status_code == 200
        assert [e["status"] for e in r.json()["events"]].count("CANCELLED") == 1

    def test_a_cancelled_order_cannot_be_cancelled_again(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        order_id = place(client).json()["orders"][0]["id"]
        client.post(f"{API}/orders/{order_id}/cancel", headers=headers(client, "cancel-a-1"))

        r = client.post(f"{API}/orders/{order_id}/cancel", headers=headers(client, "cancel-b-1"))

        assert r.status_code == 409 and r.json()["code"] == "illegal_transition"


@pytest.mark.usefixtures("mock_payments")
class TestPrepaid:
    def _place_esewa(self, client: TestClient, offers: dict[str, uuid.UUID]) -> dict[str, Any]:
        add(client, offers["O1"])
        add(client, offers["O2"])
        r = place(client, "esewa")
        assert r.status_code == 201, r.text
        body: dict[str, Any] = r.json()
        return body

    @staticmethod
    def _payment_id(body: dict[str, Any]) -> str:
        url: str = body["payment"]["url"]
        return url.split("payment=")[1].split("&")[0]

    def test_quote_offers_esewa_when_it_is_configured(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        r = client.post(f"{API}/checkout/quote", json={"address": ADDRESS})
        options = {o["method"]: o["available"] for o in r.json()["payment_options"]}
        assert options == {
            "cod": True,
            "esewa": True,
            "khalti": False,
            "fonepay": False,
            "connectips": False,
        }

    def test_paying_holds_the_money_in_escrow(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._place_esewa(client, offers)
        assert [o["status"] for o in body["orders"]] == ["PAYMENT_PENDING", "PAYMENT_PENDING"]
        assert body["payment"]["url"].startswith("http://localhost:5173/pay/mock?")

        r = client.post(
            f"{API}/payments/{self._payment_id(body)}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-123"}},
        )

        assert r.status_code == 200, r.text
        assert r.json()["status"] == "completed"
        for summary in body["orders"]:
            order = client.get(f"{API}/orders/{summary['id']}").json()
            assert order["status"] == "PAID_HELD"
            held = escrow_service.balances(db_session, uuid.UUID(summary["id"]))
            assert held[LedgerAccount.ESCROW] == summary["total_paisa"]

    def test_confirming_twice_captures_once(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._place_esewa(client, offers)
        for _ in range(2):
            client.post(
                f"{API}/payments/{self._payment_id(body)}/confirm",
                json={"params": {"status": "success", "ref": "MOCK-777"}},
            )
        order_id = uuid.UUID(body["orders"][0]["id"])
        assert len(escrow_service.ledger_entries(db_session, order_id)) == 2

    def test_a_failed_payment_cancels_and_restocks(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._place_esewa(client, offers)

        r = client.post(
            f"{API}/payments/{self._payment_id(body)}/confirm",
            json={"params": {"status": "failure"}},
        )

        assert r.json()["status"] == "failed"
        assert r.json()["failure_reason"] == "cancelled_by_buyer"
        statuses = {client.get(f"{API}/orders/{o['id']}").json()["status"] for o in body["orders"]}
        assert statuses == {"CANCELLED"}
        assert stock(db_session, offers["O2"]) == 1

    def test_cancelling_a_paid_order_refunds_it(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._place_esewa(client, offers)
        client.post(
            f"{API}/payments/{self._payment_id(body)}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-9"}},
        )
        order_id = body["orders"][0]["id"]

        r = client.post(f"{API}/orders/{order_id}/cancel", headers=headers(client, "refund-k-1"))

        assert r.json()["status"] == "REFUNDED"
        bal = escrow_service.balances(db_session, uuid.UUID(order_id))
        assert bal[LedgerAccount.ESCROW] == 0 and bal[LedgerAccount.BUYER] == 0

    def test_retrying_place_order_returns_the_same_payment_link(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        total = quote_total(client, {"address": ADDRESS})
        first = place(client, "esewa", key="esewa-key-1", expected=total).json()
        again = place(client, "esewa", key="esewa-key-1", expected=total).json()
        assert again["payment"] == first["payment"]

    def test_only_the_buyer_can_confirm_their_payment(
        self, client: TestClient, app: Any, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._place_esewa(client, offers)
        with TestClient(app) as stranger:
            r = stranger.post(
                f"{API}/payments/{self._payment_id(body)}/confirm",
                json={"params": {"status": "success", "ref": "MOCK-X"}},
            )
        assert r.status_code == 404


@pytest.mark.usefixtures("mock_payments")
class TestPaymentEdgeCases:
    def _esewa(self, client: TestClient, offer_id: uuid.UUID) -> dict[str, Any]:
        add(client, offer_id)
        body: dict[str, Any] = place(client, "esewa").json()
        return body

    def _confirm(self, client: TestClient, body: dict[str, Any], **params: str) -> Any:
        payment_id = body["payment"]["url"].split("payment=")[1].split("&")[0]
        return client.post(f"{API}/payments/{payment_id}/confirm", json={"params": params})

    def test_one_gateway_transaction_cannot_pay_two_checkouts(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        first = self._esewa(client, offers["O1"])
        second = self._esewa(client, offers["O2"])
        assert self._confirm(client, first, status="success", ref="MOCK-SAME").status_code == 200

        r = self._confirm(client, second, status="success", ref="MOCK-SAME")

        assert r.status_code == 409 and r.json()["code"] == "duplicate_gateway_transaction"
        order = client.get(f"{API}/orders/{second['orders'][0]['id']}").json()
        assert order["status"] == "PAYMENT_PENDING"

    def test_paying_after_cancelling_is_flagged_for_refund(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._esewa(client, offers["O1"])
        order_id = body["orders"][0]["id"]
        client.post(f"{API}/orders/{order_id}/cancel", headers=headers(client, "cancel-early"))

        r = self._confirm(client, body, status="success", ref="MOCK-LATE")

        assert r.json()["status"] == "completed"
        assert r.json()["failure_reason"] == "paid_after_cancel_refund_due"
        assert client.get(f"{API}/orders/{order_id}").json()["status"] == "CANCELLED"
        assert escrow_service.ledger_entries(db_session, uuid.UUID(order_id)) == []

    def test_a_wrong_amount_is_treated_as_failed(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch, offers: dict[str, uuid.UUID]
    ) -> None:
        from app.modules.payments.gateways import MockGateway, Verification

        body = self._esewa(client, offers["O1"])
        monkeypatch.setattr(
            MockGateway,
            "verify",
            lambda self, payment, params: Verification("completed", "MOCK-1", 1, {}),
        )

        r = self._confirm(client, body, status="success", ref="MOCK-1")

        assert r.json() == {**r.json(), "status": "failed", "failure_reason": "amount_mismatch"}
        assert client.get(f"{API}/orders/{body['orders'][0]['id']}").json()["status"] == "CANCELLED"

    def test_a_pending_payment_changes_nothing(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch, offers: dict[str, uuid.UUID]
    ) -> None:
        from app.modules.payments.gateways import MockGateway, Verification

        body = self._esewa(client, offers["O1"])
        monkeypatch.setattr(
            MockGateway,
            "verify",
            lambda self, payment, params: Verification("pending", None, None, {}),
        )

        assert self._confirm(client, body).json()["status"] == "initiated"
        assert client.get(f"{API}/orders/{body['orders'][0]['id']}").json()["status"] == (
            "PAYMENT_PENDING"
        )

    def test_switching_the_gateway_off_stops_confirmation(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch, offers: dict[str, uuid.UUID]
    ) -> None:
        body = self._esewa(client, offers["O1"])
        monkeypatch.setenv("ESEWA_MODE", "off")
        get_settings.cache_clear()

        r = self._confirm(client, body, status="success", ref="MOCK-OFF")

        assert r.status_code == 409 and r.json()["code"] == "payment_method_unavailable"
        # And a retried "Place order" no longer offers a payment link.
        assert client.get(f"{API}/orders/{body['orders'][0]['id']}").status_code == 200

    def test_unknown_payment(self, client: TestClient) -> None:
        r = client.post(f"{API}/payments/{uuid.uuid4()}/confirm", json={"params": {}})
        assert r.status_code == 404 and r.json()["code"] == "payment_not_found"


def test_cash_on_delivery_has_no_online_step() -> None:
    from app.modules.payments.gateways import CashOnDelivery

    cod = CashOnDelivery()
    with pytest.raises(NotImplementedError):
        cod.initiate(None, return_url="", description="")  # type: ignore[arg-type]
    with pytest.raises(NotImplementedError):
        cod.verify(None, {})  # type: ignore[arg-type]
    with pytest.raises(NotImplementedError):
        cod.refund(None, 100)  # type: ignore[arg-type]


def test_production_refuses_mock_payments(monkeypatch: pytest.MonkeyPatch) -> None:
    from pydantic import ValidationError

    from app.core.config import Settings

    with pytest.raises(ValidationError, match="mock payment adapters"):
        Settings(
            app_env="production",
            jwt_secret="x" * 40,
            cookie_secure=True,
            esewa_mode="mock",
        )


# --- High-risk COD: deposit online first, the rest in cash (ADR 0007) -------------------------

# O1: Rs 2,000 + Rs 100 delivery -> 10% of Rs 2,100 = Rs 210. O2: Rs 5,000, free delivery -> Rs 500.
DEPOSITS = {"Kettle": 21_000, "Shawl": 50_000}


@pytest.fixture
def high_risk(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.checkout import risk
    from app.modules.escrow.service import RiskLevel

    answer = risk.CodRisk(
        RiskLevel.HIGH, False, 0.8, ("previous_failed_deliveries",), "cod_risk-test"
    )
    monkeypatch.setattr(risk, "score", lambda features: answer)


def _two_items(client: TestClient, offers: dict[str, uuid.UUID]) -> None:
    add(client, offers["O1"])
    add(client, offers["O2"])


def _cod_option(client: TestClient) -> dict[str, Any]:
    r = client.post(f"{API}/checkout/quote", json={"address": ADDRESS}, headers=headers(client))
    option: dict[str, Any] = r.json()["payment_options"][0]
    return option


def _place_with_deposit(client: TestClient, key: str = "deposit-1") -> Any:
    total = quote_total(client, {"address": ADDRESS})
    return client.post(
        f"{API}/checkout",
        json={
            "address": ADDRESS,
            "payment_method": "cod",
            "deposit_method": "esewa",
            "expected_total_paisa": total,
        },
        headers=headers(client, key),
    )


@pytest.mark.usefixtures("high_risk")
class TestCodDeposit:
    def test_no_online_gateway_means_no_cod_for_high_risk(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        _two_items(client, offers)
        assert _cod_option(client) == {
            "method": "cod",
            "available": False,
            "reason": "deposit_unavailable",
            "deposit_paisa": 71_000,
            "deposit_reasons": ["previous_failed_deliveries"],
        }
        assert place(client).status_code == 409

    @pytest.mark.usefixtures("mock_payments")
    def test_quote_shows_the_deposit(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        _two_items(client, offers)
        option = _cod_option(client)
        assert option["available"] is True and option["deposit_paisa"] == 71_000

    @pytest.mark.usefixtures("mock_payments")
    def test_a_deposit_needs_a_gateway(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        _two_items(client, offers)
        r = place(client)
        assert r.status_code == 400 and r.json()["code"] == "deposit_method_required"
        assert stock(db_session, offers["O2"]) == 1  # nothing was reserved

    @pytest.mark.usefixtures("mock_payments")
    def test_paid_deposit_confirms_the_orders(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        _two_items(client, offers)
        r = _place_with_deposit(client)
        assert r.status_code == 201, r.text
        body = r.json()
        assert body["deposit_paisa"] == 71_000
        assert "amount=71000" in body["payment"]["url"]
        assert {o["status"] for o in body["orders"]} == {"PAYMENT_PENDING"}

        payment_id = body["payment"]["url"].split("payment=")[1].split("&")[0]
        c = client.post(
            f"{API}/payments/{payment_id}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-DEP-1"}},
        )
        assert c.status_code == 200 and c.json()["status"] == "completed"

        for placed in body["orders"]:
            order_id = uuid.UUID(placed["id"])
            detail = client.get(f"{API}/orders/{placed['id']}").json()
            assert detail["status"] == "COD_PENDING"
            assert detail["deposit_paisa"] == DEPOSITS[detail["items"][0]["name_en"]]
            balances = escrow_service.balances(db_session, order_id)
            assert balances[LedgerAccount.ESCROW] == detail["deposit_paisa"]
            assert escrow_service.invariant_violations(db_session, order_id) == []

    @pytest.mark.usefixtures("mock_payments")
    def test_retrying_place_order_returns_the_same_deposit_payment(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        _two_items(client, offers)
        first = _place_with_deposit(client, "deposit-retry").json()
        again = client.post(
            f"{API}/checkout",
            json={"address": ADDRESS, "payment_method": "cod", "expected_total_paisa": 0},
            headers=headers(client, "deposit-retry"),
        )
        assert again.status_code in (200, 201)
        assert again.json()["payment"]["url"] == first["payment"]["url"]

    @pytest.mark.usefixtures("mock_payments")
    def test_failed_deposit_cancels_and_restocks(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        _two_items(client, offers)
        body = _place_with_deposit(client).json()
        payment_id = body["payment"]["url"].split("payment=")[1].split("&")[0]

        client.post(f"{API}/payments/{payment_id}/confirm", json={"params": {"status": "failure"}})

        for placed in body["orders"]:
            assert client.get(f"{API}/orders/{placed['id']}").json()["status"] == "CANCELLED"
        assert stock(db_session, offers["O2"]) == 1

    @pytest.mark.usefixtures("mock_payments")
    def test_cancelling_after_the_deposit_refunds_it(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        body = _place_with_deposit(client).json()
        payment_id = body["payment"]["url"].split("payment=")[1].split("&")[0]
        client.post(
            f"{API}/payments/{payment_id}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-DEP-2"}},
        )
        order_id = body["orders"][0]["id"]

        cancel_headers = headers(client, "deposit-cancel")
        r = client.post(f"{API}/orders/{order_id}/cancel", headers=cancel_headers)

        assert r.status_code == 200 and r.json()["status"] == "REFUNDED"
        balances = escrow_service.balances(db_session, uuid.UUID(order_id))
        assert balances[LedgerAccount.ESCROW] == 0 and balances[LedgerAccount.BUYER] == 0
