"""eSewa and Khalti sandbox payments end to end, the payment timeout (T6) and gateway refunds.

The providers are replaced by a fake HTTP client that answers like their docs say; the
adapters themselves are covered in tests/unit/test_payment_gateways.py.
"""

import uuid
from collections.abc import Callable, Iterator, Mapping
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.escrow import service as escrow_service
from app.modules.escrow.models import LedgerAccount
from app.modules.payments import service as payments_service
from app.modules.payments.gateways import ESEWA_FORM_URL
from app.modules.payments.http import GatewayUnavailable, HttpResponse
from app.modules.payments.models import Payment, PaymentPurpose, PaymentStatus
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

Handler = Callable[[str, str, Any], HttpResponse]


class FakeProviders:
    """Stands in for the eSewa and Khalti sandboxes. Tests set `esewa` and `khalti` answers."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, Any]] = []
        self.esewa: Handler = lambda m, u, b: HttpResponse(200, {"status": "PENDING"})
        self.khalti: Handler = lambda m, u, b: HttpResponse(200, {"status": "Pending"})
        self.down = False

    def __call__(
        self,
        method: str,
        url: str,
        *,
        headers: Mapping[str, str] | None = None,
        json_body: Mapping[str, Any] | None = None,
    ) -> HttpResponse:
        self.calls.append((method, url, json_body))
        if self.down:
            raise GatewayUnavailable("connection refused")
        return (self.esewa if "esewa" in url else self.khalti)(method, url, json_body)


@pytest.fixture
def providers(monkeypatch: pytest.MonkeyPatch) -> Iterator[FakeProviders]:
    fake = FakeProviders()
    monkeypatch.setattr(payments_service, "urllib_client", lambda timeout: fake)
    yield fake


def use(monkeypatch: pytest.MonkeyPatch, **env: str) -> None:
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def _fresh_settings() -> Iterator[None]:
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def offers(db_session: Session) -> dict[str, uuid.UUID]:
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


def headers(client: TestClient, key: str | None = None) -> dict[str, str]:
    h = csrf_headers(client) if "tcn_csrf" in client.cookies else {}
    if key:
        h["Idempotency-Key"] = key
    return h


def checkout(
    client: TestClient, offers: dict[str, uuid.UUID], method: str, *, key: str | None = None
) -> Any:
    for ref in ("O1", "O2"):
        r = client.post(
            f"{API}/cart/items",
            json={"offer_id": str(offers[ref]), "quantity": 1},
            headers=headers(client),
        )
        assert r.status_code == 201, r.text
    return place(client, method, key=key)


def place(
    client: TestClient, method: str, *, key: str | None = None, total: int | None = None
) -> Any:
    if total is None:
        quote = client.post(
            f"{API}/checkout/quote", json={"address": ADDRESS}, headers=headers(client)
        )
        total = int(quote.json()["total_paisa"])
    return client.post(
        f"{API}/checkout",
        json={"address": ADDRESS, "payment_method": method, "expected_total_paisa": total},
        headers=headers(client, key or str(uuid.uuid4())),
    )


def only_payment(session: Session) -> Payment:
    session.expire_all()
    return session.scalars(select(Payment).where(Payment.purpose != PaymentPurpose.REFUND)).one()


def refunds(session: Session) -> list[Payment]:
    session.expire_all()
    return list(session.scalars(select(Payment).where(Payment.purpose == PaymentPurpose.REFUND)))


def statuses(client: TestClient, body: dict[str, Any]) -> set[str]:
    return {client.get(f"{API}/orders/{o['id']}").json()["status"] for o in body["orders"]}


def stock(session: Session, offer_id: uuid.UUID) -> int:
    session.expire_all()
    return session.get(Offer, offer_id).stock  # type: ignore[union-attr]


def esewa_status(status: str, total: float, ref: str | None = "0007G36") -> Handler:
    return lambda m, u, b: HttpResponse(
        200, {"product_code": "EPAYTEST", "status": status, "total_amount": total, "ref_id": ref}
    )


# --- eSewa sandbox ----------------------------------------------------------------------------


class TestEsewaSandbox:
    @pytest.fixture(autouse=True)
    def _esewa(self, monkeypatch: pytest.MonkeyPatch, providers: FakeProviders) -> None:
        use(monkeypatch, ESEWA_MODE="sandbox")

    def test_the_buyer_is_sent_to_esewa_with_a_signed_form(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()

        payment = only_payment(db_session)
        form = body["payment"]["form_fields"]
        assert body["payment"]["url"] == ESEWA_FORM_URL
        assert form["transaction_uuid"] == str(payment.id)
        assert form["total_amount"] == str(body["total_paisa"] // 100)
        assert form["success_url"] == f"http://localhost:5173/checkout/payment/{payment.id}"
        assert form["signature"]
        assert payment.mode == "sandbox"

    def test_retrying_place_order_starts_esewa_with_a_new_transaction(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        # eSewa refuses a second form with the same transaction_uuid ("Duplicate transaction
        # UUID"), so the retry must not resend the first one.
        first = checkout(client, offers, "esewa", key="esewa-k1").json()
        again = place(client, "esewa", key="esewa-k1", total=first["total_paisa"]).json()

        payment = only_payment(db_session)
        uuids = [first["payment"]["form_fields"]["transaction_uuid"]]
        uuids.append(again["payment"]["form_fields"]["transaction_uuid"])
        assert uuids == [str(payment.id), f"{payment.id}-2"]
        assert payment.raw_response["initiation"] == {"transaction_uuids": uuids}

        # Paid on the first page (an older tab): still found and captured.
        def answer(method: str, url: str, body: Any) -> HttpResponse:
            paid = f"transaction_uuid={payment.id}&" in url + "&"
            status = "COMPLETE" if paid else "NOT_FOUND"
            return HttpResponse(200, {"status": status, "total_amount": first["total_paisa"] / 100})

        providers.esewa = answer
        r = client.post(f"{API}/payments/{payment.id}/confirm", json={"params": {}})

        assert r.json()["status"] == "completed"
        assert statuses(client, first) == {"PAID_HELD"}

    def test_a_completed_status_check_holds_the_money(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        providers.esewa = esewa_status("COMPLETE", body["total_paisa"] / 100)
        payment = only_payment(db_session)

        r = client.post(f"{API}/payments/{payment.id}/confirm", json={"params": {"data": "x"}})

        assert r.status_code == 200, r.text
        assert r.json() == {
            "payment_id": str(payment.id),
            "checkout_id": body["checkout_id"],
            "checkout_number": body["number"],
            "method": "esewa",
            "status": "completed",
            "failure_reason": None,
            "unpaid_items": [],
        }
        assert statuses(client, body) == {"PAID_HELD"}
        held = escrow_service.balances(db_session, uuid.UUID(body["orders"][0]["id"]))
        assert held[LedgerAccount.ESCROW] == body["orders"][0]["total_paisa"]
        assert only_payment(db_session).gateway_txn_id == "0007G36"

    def test_an_amount_that_differs_from_the_checkout_is_refused(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        providers.esewa = esewa_status("COMPLETE", 10.0)

        r = client.post(
            f"{API}/payments/{only_payment(db_session).id}/confirm", json={"params": {}}
        )

        assert (r.json()["status"], r.json()["failure_reason"]) == ("failed", "amount_mismatch")
        assert statuses(client, body) == {"CANCELLED"}

    def test_coming_back_through_the_failure_url_cancels(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        providers.esewa = esewa_status("NOT_FOUND", body["total_paisa"] / 100, ref=None)

        r = client.post(
            f"{API}/payments/{only_payment(db_session).id}/confirm",
            json={"params": {"result": "failed"}},
        )

        assert r.json()["failure_reason"] == "cancelled_by_buyer"
        assert statuses(client, body) == {"CANCELLED"}
        assert stock(db_session, offers["O2"]) == 1

    def test_an_unreachable_gateway_changes_nothing(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        providers.down = True

        r = client.post(
            f"{API}/payments/{only_payment(db_session).id}/confirm", json={"params": {}}
        )

        assert r.status_code == 503 and r.json()["code"] == "payment_gateway_unavailable"
        assert statuses(client, body) == {"PAYMENT_PENDING"}
        assert only_payment(db_session).status is PaymentStatus.INITIATED

    def test_refunds_are_recorded_for_the_merchant_portal(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        providers.esewa = esewa_status("COMPLETE", body["total_paisa"] / 100)
        client.post(f"{API}/payments/{only_payment(db_session).id}/confirm", json={"params": {}})
        order = body["orders"][1]

        r = client.post(
            f"{API}/orders/{order['id']}/cancel", headers=headers(client, "cancel-esewa-1")
        )

        assert r.json()["status"] == "REFUNDED"
        assert r.json()["refund"] == {
            "state": "manual",
            "amount_paisa": order["total_paisa"],
            "method": "esewa",
        }


# --- Khalti sandbox ---------------------------------------------------------------------------


def khalti_started(m: str, u: str, b: Any) -> HttpResponse:
    if u.endswith("/initiate/"):
        return HttpResponse(
            200,
            {
                "pidx": "PIDX-1",
                "payment_url": "https://test-pay.khalti.com/?pidx=PIDX-1",
                "expires_at": "2099-01-01T00:00:00+05:45",
                "expires_in": 1800,
            },
        )
    return HttpResponse(200, {"pidx": b["pidx"], "status": "Pending", "transaction_id": None})


class TestKhaltiSandbox:
    def test_without_a_test_key_khalti_is_not_offered(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch, offers: dict[str, uuid.UUID]
    ) -> None:
        use(monkeypatch, KHALTI_MODE="sandbox", KHALTI_SECRET_KEY="test_secret_key_replace_me")
        client.post(
            f"{API}/cart/items",
            json={"offer_id": str(offers["O1"]), "quantity": 1},
            headers=headers(client),
        )

        r = client.post(f"{API}/checkout/quote", json={"address": ADDRESS})

        options = {o["method"]: o["available"] for o in r.json()["payment_options"]}
        assert options["khalti"] is False

    @pytest.fixture
    def khalti(self, monkeypatch: pytest.MonkeyPatch, providers: FakeProviders) -> FakeProviders:
        use(monkeypatch, KHALTI_MODE="sandbox", KHALTI_SECRET_KEY="sandbox-key-for-tests")
        providers.khalti = khalti_started
        return providers

    def test_paying_with_khalti_holds_the_money(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        khalti: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "khalti").json()
        assert body["payment"] == {
            "url": "https://test-pay.khalti.com/?pidx=PIDX-1",
            "form_fields": {},
        }
        total = body["total_paisa"]
        khalti.khalti = lambda m, u, b: HttpResponse(
            200,
            {
                "pidx": b["pidx"],
                "status": "Completed",
                "total_amount": total,
                "transaction_id": "TX9",
            },
        )

        r = client.post(
            f"{API}/payments/{only_payment(db_session).id}/confirm",
            json={"params": {"pidx": "PIDX-1", "status": "Completed"}},
        )

        assert r.json()["status"] == "completed"
        assert khalti.calls[-1][2] == {"pidx": "PIDX-1"}
        assert statuses(client, body) == {"PAID_HELD"}

    def test_retrying_place_order_reuses_the_live_khalti_page(
        self, client: TestClient, offers: dict[str, uuid.UUID], khalti: FakeProviders
    ) -> None:
        first = checkout(client, offers, "khalti", key="khalti-k").json()
        again = place(client, "khalti", key="khalti-k", total=first["total_paisa"]).json()

        assert again["payment"] == first["payment"]
        assert sum(1 for c in khalti.calls if c[1].endswith("/initiate/")) == 1

    def test_an_expired_khalti_page_is_started_again(
        self, client: TestClient, offers: dict[str, uuid.UUID], khalti: FakeProviders
    ) -> None:
        def expired(m: str, u: str, b: Any) -> HttpResponse:
            answer = khalti_started(m, u, b)
            return HttpResponse(200, {**answer.body, "expires_at": "2020-01-01T00:00:00+05:45"})

        khalti.khalti = expired
        first = checkout(client, offers, "khalti", key="khalti-exp").json()
        place(client, "khalti", key="khalti-exp", total=first["total_paisa"])

        assert sum(1 for c in khalti.calls if c[1].endswith("/initiate/")) == 2

    def test_khalti_down_at_checkout_places_nothing(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        khalti: FakeProviders,
    ) -> None:
        khalti.down = True

        r = checkout(client, offers, "khalti")

        assert r.status_code == 503 and r.json()["code"] == "payment_gateway_unavailable"
        assert db_session.scalars(select(Payment)).all() == []
        assert stock(db_session, offers["O2"]) == 1

    def test_cancelling_a_paid_order_refunds_it_through_khalti(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        khalti: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "khalti").json()
        total = body["total_paisa"]
        khalti.khalti = lambda m, u, b: HttpResponse(
            200,
            {
                "pidx": "PIDX-1",
                "status": "Completed",
                "total_amount": total,
                "transaction_id": "TX9",
            },
        )
        client.post(f"{API}/payments/{only_payment(db_session).id}/confirm", json={"params": {}})
        khalti.khalti = lambda m, u, b: HttpResponse(
            200, {"detail": "Transaction refund successful."}
        )
        order = body["orders"][0]

        r = client.post(
            f"{API}/orders/{order['id']}/cancel", headers=headers(client, "cancel-khalti-1")
        )
        client.post(
            f"{API}/orders/{order['id']}/cancel", headers=headers(client, "cancel-khalti-1")
        )

        assert r.json()["refund"] == {
            "state": "sent",
            "amount_paisa": order["total_paisa"],
            "method": "khalti",
        }
        _, url, sent = khalti.calls[-1]
        assert url == "https://dev.khalti.com/api/merchant-transaction/TX9/refund/"
        assert sent == {"amount": order["total_paisa"]}  # part of a two-seller payment
        assert len(refunds(db_session)) == 1  # the replayed cancel refunds nothing more

    def test_a_refund_khalti_rejects_is_shown_as_failed(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        khalti: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "khalti").json()
        total = body["total_paisa"]
        khalti.khalti = lambda m, u, b: HttpResponse(
            200,
            {
                "pidx": "PIDX-1",
                "status": "Completed",
                "total_amount": total,
                "transaction_id": "TX9",
            },
        )
        client.post(f"{API}/payments/{only_payment(db_session).id}/confirm", json={"params": {}})
        khalti.khalti = lambda m, u, b: HttpResponse(400, {"detail": "Refund not allowed"})

        r = client.post(
            f"{API}/orders/{body['orders'][0]['id']}/cancel",
            headers=headers(client, "cancel-khalti-3"),
        )

        assert r.json()["refund"]["state"] == "failed"
        assert refunds(db_session)[0].failure_reason == "refund_rejected_by_gateway"

    def test_a_refund_that_cannot_reach_khalti_is_retried_by_the_sweep(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        khalti: FakeProviders,
    ) -> None:
        body = checkout(client, offers, "khalti").json()
        total = body["total_paisa"]
        khalti.khalti = lambda m, u, b: HttpResponse(
            200,
            {
                "pidx": "PIDX-1",
                "status": "Completed",
                "total_amount": total,
                "transaction_id": "TX9",
            },
        )
        client.post(f"{API}/payments/{only_payment(db_session).id}/confirm", json={"params": {}})
        order = body["orders"][0]
        khalti.down = True

        r = client.post(
            f"{API}/orders/{order['id']}/cancel", headers=headers(client, "cancel-khalti-2")
        )
        assert r.json()["refund"]["state"] == "processing"

        khalti.down = False
        khalti.khalti = lambda m, u, b: HttpResponse(
            200, {"detail": "Transaction refund successful."}
        )
        later = refunds(db_session)[0].updated_at + timedelta(minutes=11)
        report = payments_service.expire_stale(db_session, now=later)

        assert report.refunds_retried == 1
        assert client.get(f"{API}/orders/{order['id']}").json()["refund"]["state"] == "sent"


# --- Payment timeout (T6) and late payments -----------------------------------------------


@pytest.fixture
def mock_esewa(monkeypatch: pytest.MonkeyPatch) -> None:
    use(monkeypatch, ESEWA_MODE="mock")


def pay_result(client: TestClient, payment: Payment, status: str) -> Any:
    """Come back from the mock payment page with `status`."""
    return client.post(
        f"{API}/payments/{payment.id}/confirm",
        json={"params": {"status": status, "ref": "MOCK-CART"}},
        headers=headers(client),
    )


def cart_lines(client: TestClient) -> dict[str, int]:
    """Product name -> quantity of what is in the cart now."""
    groups = client.get(f"{API}/cart").json()["groups"]
    return {i["name_en"]: i["quantity"] for g in groups for i in g["items"]}


@pytest.mark.usefixtures("mock_esewa")
class TestUnpaidItemsGoBackToTheCart:
    def test_after_a_cancelled_payment(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        assert cart_lines(client) == {}

        assert pay_result(client, only_payment(db_session), "failure").json()["status"] == "failed"

        assert statuses(client, body) == {"CANCELLED"}
        assert cart_lines(client) == {"Kettle": 1, "Shawl": 1}
        assert client.get(f"{API}/cart").json()["can_checkout"] is True

    def test_for_a_signed_in_buyer(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        login(client, make_user(db_session))
        checkout(client, offers, "esewa")

        pay_result(client, only_payment(db_session), "failure")

        assert cart_lines(client) == {"Kettle": 1, "Shawl": 1}

    def test_after_30_minutes_without_a_payment(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        late = only_payment(db_session).created_at + timedelta(minutes=31)

        payments_service.expire_stale(db_session, now=late)

        assert cart_lines(client) == {"Kettle": 1, "Shawl": 1}

    def test_only_once(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        payment = only_payment(db_session)
        pay_result(client, payment, "failure")

        pay_result(client, payment, "failure")  # the page is loaded again

        assert cart_lines(client) == {"Kettle": 1, "Shawl": 1}

    def test_but_a_line_added_again_stays_as_it_is(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        again = {"offer_id": str(offers["O1"]), "quantity": 2}
        client.post(f"{API}/cart/items", json=again, headers=headers(client))

        pay_result(client, only_payment(db_session), "failure")

        assert cart_lines(client) == {"Kettle": 2, "Shawl": 1}

    def test_but_not_an_offer_withdrawn_meanwhile(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        withdrawn = db_session.get(Offer, offers["O2"])
        assert withdrawn is not None
        withdrawn.is_active = False
        db_session.commit()

        pay_result(client, only_payment(db_session), "failure")

        assert cart_lines(client) == {"Kettle": 1}

    def test_but_not_when_the_payment_went_through(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")

        assert (
            pay_result(client, only_payment(db_session), "success").json()["status"] == "completed"
        )

        assert cart_lines(client) == {}

    def test_but_not_when_the_buyer_cancels_the_order(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()

        for order in body["orders"]:
            r = client.post(
                f"{API}/orders/{order['id']}/cancel",
                json={"reason": None},
                headers=headers(client, f"cancel-{order['id']}"),
            )
            assert r.status_code == 200, r.text

        assert cart_lines(client) == {}


def came_back(result: Any) -> dict[str, tuple[int, int]]:
    """Product name -> (how many were ordered, how many are in the cart)."""
    return {i["name_en"]: (i["quantity"], i["in_cart"]) for i in result.json()["unpaid_items"]}


@pytest.mark.usefixtures("mock_esewa")
class TestTheAnswerSaysWhatCameBack:
    @pytest.mark.parametrize("signed_in", [False, True])
    def test_everything(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        signed_in: bool,
    ) -> None:
        if signed_in:
            login(client, make_user(db_session))
        checkout(client, offers, "esewa")

        failed = pay_result(client, only_payment(db_session), "failure")

        assert came_back(failed) == {"Kettle": (1, 1), "Shawl": (1, 1)}

    def test_but_not_a_withdrawn_offer_whatever_else_the_cart_holds(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        for ref in ("O1", "O2"):
            withdrawn = db_session.get(Offer, offers[ref])
            assert withdrawn is not None
            withdrawn.is_active = False
        db_session.commit()

        failed = pay_result(client, only_payment(db_session), "failure")

        assert came_back(failed) == {"Kettle": (1, 0), "Shawl": (1, 0)}

    def test_and_how_many_when_fewer_were_added_again_meanwhile(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        def add_kettles(quantity: int) -> None:
            body = {"offer_id": str(offers["O1"]), "quantity": quantity}
            assert client.post(f"{API}/cart/items", json=body, headers=headers(client)).is_success

        add_kettles(2)
        assert place(client, "esewa").status_code == 201
        add_kettles(1)  # this line stays as the buyer left it

        failed = pay_result(client, only_payment(db_session), "failure")

        assert came_back(failed) == {"Kettle": (2, 1)}

    def test_a_reload_tells_what_is_in_the_cart_by_then(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        payment = only_payment(db_session)
        pay_result(client, payment, "failure")
        groups = client.get(f"{API}/cart").json()["groups"]
        [kettle] = [i for g in groups for i in g["items"] if i["name_en"] == "Kettle"]
        client.delete(f"{API}/cart/items/{kettle['id']}", headers=headers(client))

        again = pay_result(client, payment, "failure")

        assert came_back(again) == {"Kettle": (1, 0), "Shawl": (1, 1)}

    def test_an_order_the_buyer_cancelled_first_is_left_out(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        orders = checkout(client, offers, "esewa").json()["orders"]
        first = client.get(f"{API}/orders/{orders[0]['id']}").json()
        r = client.post(
            f"{API}/orders/{first['id']}/cancel",
            json={"reason": None},
            headers=headers(client, f"cancel-{first['id']}"),
        )
        assert r.status_code == 200, r.text

        failed = pay_result(client, only_payment(db_session), "failure")

        assert first["items"][0]["name_en"] not in came_back(failed)
        assert list(came_back(failed).values()) == [(1, 1)]

    def test_nothing_after_a_payment_that_went_through(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")

        paid = pay_result(client, only_payment(db_session), "success")

        assert paid.json()["status"] == "completed" and paid.json()["unpaid_items"] == []


@pytest.mark.usefixtures("mock_esewa")
class TestPaymentTimeout:
    def test_nothing_happens_before_the_timeout(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        soon = only_payment(db_session).created_at + timedelta(minutes=29)

        report = payments_service.expire_stale(db_session, now=soon)

        assert report.checked == 0
        assert statuses(client, body) == {"PAYMENT_PENDING"}

    def test_unpaid_orders_are_cancelled_and_restocked_after_30_minutes(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        late = only_payment(db_session).created_at + timedelta(minutes=31)

        report = payments_service.expire_stale(db_session, now=late)

        assert (report.checked, report.orders_timed_out) == (1, 2)
        assert statuses(client, body) == {"CANCELLED"}
        assert stock(db_session, offers["O2"]) == 1
        events = client.get(f"{API}/orders/{body['orders'][0]['id']}").json()["events"]
        assert events[-1] == {
            **events[-1],
            "status": "CANCELLED",
            "by": "system",
            "reason": "payment_timeout",
        }
        # The payment stays open, so a payment that still arrives is found and refunded.
        assert only_payment(db_session).status is PaymentStatus.INITIATED

    def test_a_payment_after_the_timeout_is_refunded(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        payment = only_payment(db_session)
        payments_service.expire_stale(db_session, now=payment.created_at + timedelta(minutes=31))

        r = client.post(
            f"{API}/payments/{payment.id}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-LATE-1"}},
        )

        assert r.json()["failure_reason"] == "paid_after_cancel_refund_due"
        [refund] = refunds(db_session)
        assert (refund.status, refund.amount_paisa, refund.order_id) == (
            PaymentStatus.COMPLETED,
            body["total_paisa"],
            None,
        )
        order = client.get(f"{API}/orders/{body['orders'][0]['id']}").json()
        assert order["refund"] == {
            "state": "sent",
            "amount_paisa": body["total_paisa"],
            "method": "esewa",
        }
        assert escrow_service.ledger_entries(db_session, uuid.UUID(order["id"])) == []

    def test_a_payment_found_completed_at_the_timeout_is_captured(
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
        late = only_payment(db_session).created_at + timedelta(minutes=31)

        report = payments_service.expire_stale(db_session, now=late)

        assert report.captured == 1
        assert statuses(client, body) == {"PAID_HELD"}

    def test_an_unreachable_gateway_still_releases_the_stock(
        self,
        client: TestClient,
        db_session: Session,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
        providers: FakeProviders,
    ) -> None:
        use(monkeypatch, ESEWA_MODE="sandbox")
        body = checkout(client, offers, "esewa").json()
        providers.down = True
        late = only_payment(db_session).created_at + timedelta(minutes=31)

        report = payments_service.expire_stale(db_session, now=late)

        assert (report.unreachable, report.orders_timed_out) == (1, 2)
        assert statuses(client, body) == {"CANCELLED"}

    def test_a_payment_still_open_after_a_day_is_abandoned(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        payment = only_payment(db_session)

        report = payments_service.expire_stale(
            db_session, now=payment.created_at + timedelta(hours=25)
        )

        assert report.abandoned == 1
        assert (only_payment(db_session).status, only_payment(db_session).failure_reason) == (
            PaymentStatus.FAILED,
            "abandoned",
        )

    def test_an_order_refunded_by_the_buyer_gets_its_mock_refund(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        client.post(
            f"{API}/payments/{only_payment(db_session).id}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-5"}},
        )
        order = body["orders"][1]

        r = client.post(
            f"{API}/orders/{order['id']}/cancel", headers=headers(client, "cancel-mock-1")
        )

        assert r.json()["refund"] == {
            "state": "sent",
            "amount_paisa": order["total_paisa"],
            "method": "esewa",
        }
        other = client.get(f"{API}/orders/{body['orders'][0]['id']}").json()
        assert other["status"] == "PAID_HELD" and other["refund"] is None

    def test_switching_the_gateway_off_still_times_out_the_orders(
        self,
        client: TestClient,
        db_session: Session,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        use(monkeypatch, ESEWA_MODE="off")

        payments_service.expire_stale(
            db_session, now=only_payment(db_session).created_at + timedelta(minutes=31)
        )

        assert statuses(client, body) == {"CANCELLED"}

    def test_a_refund_after_the_gateway_was_switched_off_is_manual(
        self,
        client: TestClient,
        db_session: Session,
        monkeypatch: pytest.MonkeyPatch,
        offers: dict[str, uuid.UUID],
    ) -> None:
        body = checkout(client, offers, "esewa").json()
        client.post(
            f"{API}/payments/{only_payment(db_session).id}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-6"}},
        )
        use(monkeypatch, ESEWA_MODE="off")

        r = client.post(
            f"{API}/orders/{body['orders'][0]['id']}/cancel",
            headers=headers(client, "cancel-mock-2"),
        )

        assert r.json()["refund"]["state"] == "manual"

    def test_the_sweep_writes_a_refund_that_was_never_recorded(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        checkout(client, offers, "esewa")
        payment = only_payment(db_session)
        # A crash right after a late payment was flagged, before its refund row was written.
        payment.status = PaymentStatus.COMPLETED
        payment.gateway_txn_id = "MOCK-CRASH"
        payment.failure_reason = payments_service.REFUND_DUE
        db_session.commit()

        report = payments_service.expire_stale(db_session)

        assert report.refunds_retried == 1
        assert [r.status for r in refunds(db_session)] == [PaymentStatus.COMPLETED]


@pytest.mark.parametrize(
    ("value", "expired"),
    [("not a date", True), ("2020-01-01T00:00:00", True), ("2999-01-01T00:00:00", False)],
)
def test_page_expiry_reading(value: str, expired: bool) -> None:
    assert payments_service._expired(value) is expired
