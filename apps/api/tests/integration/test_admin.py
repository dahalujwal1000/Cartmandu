"""Admin panel: seller verification, disputes, failed deliveries and the audit log (ADR 0011)."""

import uuid
from collections.abc import Callable, Iterator
from datetime import date
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.core import ml
from app.core.db import get_db
from app.modules.admin.models import AuditLog
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.delivery import service as delivery_service
from app.modules.delivery.models import DeliveryTask, FailureReason
from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, LedgerAccount, Order, OrderStatus, PaymentMethod
from app.modules.users.models import SellerVerificationStatus, User
from app.modules.users.service import UserRole, find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user

API = "/api/v1"
PASSWORD = "test-password-123"
S = OrderStatus
A = LedgerAccount
TOTAL = 210_000  # Rs 2,000 kettle + Rs 100 delivery
COMMISSION = 10_500  # 5%


class FakeSender:
    def __init__(self) -> None:
        self.codes: list[str] = []

    def send(self, *, phone: str, order_number: str, code: str) -> None:
        self.codes.append(code)


@pytest.fixture(autouse=True)
def outbox(monkeypatch: pytest.MonkeyPatch) -> FakeSender:
    fake = FakeSender()
    monkeypatch.setattr(delivery_service, "sender", lambda: fake)
    return fake


@pytest.fixture
def shop(db_session: Session) -> dict[str, Any]:
    """SA sells a kettle (stock 8) and socks; SB is a verified seller with nothing to do here."""
    sa, sb = seller("SA"), seller("SB")
    import_catalogue(
        db_session,
        [sa, sb],
        [
            product("K1", name="Kettle", offers=[offer("SA", 200_000, fee=10_000, stock=8)]),
            product("S1", name="Socks", offers=[offer("SA", 50_000, stock=20)]),
        ],
        demo_password=PASSWORD,
    )
    kettle = db_session.scalar(
        select(Offer.id)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Product.external_ref == "K1")
    )
    return {
        "kettle": kettle,
        "SA": find_by_email(db_session, sa.email),
        "SB": find_by_email(db_session, sb.email),
        "admin": make_user(db_session, UserRole.ADMIN, password=PASSWORD),
        "buyer": make_user(db_session),
        "rider": make_user(db_session, UserRole.RIDER),
    }


@pytest.fixture
def as_user(app: FastAPI, db_session: Session) -> Iterator[Callable[..., TestClient]]:
    app.dependency_overrides[get_db] = lambda: db_session
    opened: list[TestClient] = []

    def make(user: User, password: str = PASSWORD) -> TestClient:
        c = TestClient(app)
        c.__enter__()
        opened.append(c)
        login(c, user, password)
        return c

    yield make
    for c in opened:
        c.__exit__(None, None, None)
    app.dependency_overrides.clear()


@pytest.fixture
def admin(as_user: Callable[..., TestClient], shop: dict[str, Any]) -> TestClient:
    return as_user(shop["admin"])


def post(c: TestClient, url: str, body: dict[str, Any], key: str | None = None) -> Any:
    headers = csrf_headers(c)
    if key is not None:
        headers["Idempotency-Key"] = key
    return c.post(f"{API}{url}", json=body, headers=headers)


def place(session: Session, shop: dict[str, Any], *, cod: bool = False) -> Order:
    """One kettle from SA: paid and held (prepaid) or waiting for cash on delivery."""
    checkout = escrow.create_checkout(
        session,
        escrow.NewCheckout(
            buyer_id=shop["buyer"].id,
            guest_token_hash=None,
            idempotency_key=f"test-{uuid.uuid4()}",
            address={"district": "Lalitpur"},
            payment_method=PaymentMethod.COD if cod else PaymentMethod.ESEWA,
            orders=[
                escrow.NewOrder(
                    seller_id=shop["SA"].id,
                    ships_from_district="Kathmandu",
                    subtotal_paisa=200_000,
                    delivery_fee_paisa=10_000,
                    earliest_date=date(2026, 12, 9),
                    latest_date=date(2026, 12, 10),
                    risk_level=None,
                    deposit_paisa=0,
                    items=[
                        escrow.NewItem(
                            offer_id=shop["kettle"],
                            product_slug="product-k1",
                            name_en="Kettle",
                            name_ne=None,
                            variant_attributes={},
                            image=None,
                            unit_price_paisa=200_000,
                            quantity=1,
                        )
                    ],
                )
            ],
        ),
    )
    session.commit()
    order = checkout.orders[0]
    if not cod:
        escrow.transition(
            session,
            order.id,
            S.PAID_HELD,
            actor=escrow.SYSTEM,
            idempotency_key=f"pay-{order.id}",
            facts=escrow.Facts(payment_verified_paisa=TOTAL),
        )
    return order


def ship(session: Session, shop: dict[str, Any], order: Order) -> DeliveryTask:
    delivery_service.ship(
        session,
        order.id,
        actor=escrow.Actor(ActorRole.SELLER, shop["SA"].id),
        idempotency_key=f"ship-{uuid.uuid4()}",
    )
    task = delivery_service.latest_task(session, order.id)
    assert task is not None
    return task


def disputed_at_door(session: Session, shop: dict[str, Any], *, cod: bool = False) -> Order:
    """Five wrong codes lock the delivery code: the order goes to an admin (T15)."""
    order = place(session, shop, cod=cod)
    task = ship(session, shop, order)
    delivery_service.arrived(session, task.rider_id, task.id)
    for _ in range(5):
        with pytest.raises((delivery_service.OtpIncorrectError, delivery_service.OtpLockedError)):
            delivery_service.verify(session, task.rider_id, task.id, "000000", cash_collected=cod)
    session.refresh(order)
    assert order.status is S.DISPUTED
    return order


def failed_three_times(session: Session, shop: dict[str, Any], *, cod: bool = False) -> Order:
    order = place(session, shop, cod=cod)
    for _ in range(3):
        task = ship(session, shop, order)
        delivery_service.failed(session, task.rider_id, task.id, FailureReason.NOT_HOME)
    session.refresh(order)
    assert order.status is S.FAILED_DELIVERY
    return order


def audit_rows(session: Session) -> list[AuditLog]:
    return list(session.scalars(select(AuditLog).order_by(AuditLog.created_at)))


# --- Access ----------------------------------------------------------------------------------


class TestAccess:
    @pytest.mark.parametrize("role", [UserRole.BUYER, UserRole.SELLER, UserRole.RIDER])
    def test_only_admins(
        self,
        role: UserRole,
        as_user: Callable[..., TestClient],
        shop: dict[str, Any],
        db_session: Session,
    ) -> None:
        user = (
            shop["SA"]
            if role is UserRole.SELLER
            else make_user(db_session, role, password=PASSWORD)
        )
        c = as_user(user)

        assert c.get(f"{API}/admin/activity").status_code == 403
        assert c.get(f"{API}/admin/overview").status_code == 403
        assert c.get(f"{API}/admin/sellers").status_code == 403
        r = post(c, f"/admin/sellers/{shop['SA'].id}/verification", {"decision": "rejected"})
        assert r.status_code == 403

    def test_marketplace_activity(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        order = place(db_session, shop, cod=True)
        place(db_session, shop, cod=False)
        task = ship(db_session, shop, order)
        delivery_service.arrived(db_session, task.rider_id, task.id)
        delivery_service.verify(
            db_session, task.rider_id, task.id, outbox.codes[-1], cash_collected=True
        )
        report = admin.get(f"{API}/admin/activity").json()
        assert report["verified_sellers"] == 2
        assert report["users"] == 5
        assert len(report["days"]) == 30
        assert sum(d["placed"] for d in report["days"]) == 2
        assert sum(d["gross_paisa"] for d in report["days"]) == TOTAL
        assert report["days"][-1]["delivered"] == 1

    def test_overview_counts_what_waits(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        make_user(db_session, UserRole.SELLER)  # a new application, pending
        disputed_at_door(db_session, shop)
        failed_three_times(db_session, shop)

        assert admin.get(f"{API}/admin/overview").json() == {
            "complaints": 0,
            "pending_sellers": 1,
            "disputes": 1,
            "flagged_orders": 1,
            "held_reviews": 0,
            "returns_waiting": 0,
            "chat_reports": 0,
            "ledger_problems": 0,
        }


class TestOrders:
    def test_finds_an_order_by_number_shop_product_or_delivery_phone(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        first, second = place(db_session, shop), place(db_session, shop)
        second.checkout.address_snapshot = {"district": "Lalitpur", "phone": "9800000077"}
        db_session.commit()

        def numbers(q: str) -> list[str]:
            page = admin.get(f"{API}/admin/orders", params={"q": q}).json()
            assert page["total"] == len(page["items"])
            return [item["number"] for item in page["items"]]

        assert numbers("") == [second.number, first.number]
        assert numbers(first.number.lower()) == [first.number]
        assert numbers("kettle") == numbers(shop["SA"].seller_profile.business_name) == numbers("")
        for typed in ("9800000077", "+977 980-0000077", "९८००००००७७"):
            assert numbers(typed) == [second.number]
        assert numbers("no such order") == []

    def test_shows_who_to_call(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        shop["SA"].phone, shop["rider"].phone = "9800000011", "9800000022"
        order = disputed_at_door(db_session, shop)
        order.checkout.address_snapshot = {"district": "Lalitpur", "phone": "9800000033"}
        db_session.commit()

        case = admin.get(f"{API}/admin/orders").json()["items"][0]

        assert case["seller_phone"] == "9800000011" and case["buyer_phone"] == "9800000033"
        assert case["delivery"]["rider_phone"] == "9800000022"

    def test_is_for_admins_only(
        self, as_user: Callable[..., TestClient], shop: dict[str, Any]
    ) -> None:
        assert as_user(shop["SB"]).get(f"{API}/admin/orders").status_code == 403


# --- Sellers ---------------------------------------------------------------------------------


class TestSellers:
    def test_pending_queue_oldest_first_with_counts(
        self, admin: TestClient, db_session: Session
    ) -> None:
        first = make_user(db_session, UserRole.SELLER)
        second = make_user(db_session, UserRole.SELLER)
        # One test transaction gives both the same now(): make the first one older.
        db_session.execute(
            text(
                "UPDATE seller_profiles SET created_at = created_at - interval '1 day' "
                "WHERE user_id = :id"
            ),
            {"id": first.id},
        )
        db_session.commit()

        page = admin.get(f"{API}/admin/sellers").json()

        assert [s["user_id"] for s in page["items"]] == [str(first.id), str(second.id)]
        assert page["counts"] == {"pending": 2, "verified": 2, "rejected": 0}
        assert page["items"][0]["listings"] == 0 and page["items"][0]["email"] == first.email

    def test_search_and_other_statuses(self, admin: TestClient, shop: dict[str, Any]) -> None:
        page = admin.get(
            f"{API}/admin/sellers", params={"status": "verified", "q": "pasal sa"}
        ).json()

        assert [s["user_id"] for s in page["items"]] == [str(shop["SA"].id)]
        assert page["items"][0]["listings"] == 2 and page["items"][0]["listings_shown"] == 2

    def test_verify_lets_the_seller_list(
        self,
        admin: TestClient,
        as_user: Callable[..., TestClient],
        db_session: Session,
    ) -> None:
        applicant = make_user(db_session, UserRole.SELLER, password=PASSWORD)

        r = post(admin, f"/admin/sellers/{applicant.id}/verification", {"decision": "verified"})

        assert r.status_code == 200, r.text
        assert r.json()["changed"] is True and r.json()["seller"]["status"] == "verified"
        new = {
            "name_en": "Lokta notebook",
            "category": "stationery",
            "price_paisa": 45_000,
            "stock": 3,
        }
        listed = post(as_user(applicant), "/seller/products", new)
        assert listed.status_code != 403, listed.text
        [row] = audit_rows(db_session)
        assert (row.action, row.entity_type, row.entity_id) == (
            "seller_verified",
            "seller",
            applicant.id,
        )
        assert row.details == {
            "from": "pending",
            "to": "verified",
            "reason": None,
            "listings_hidden": 0,
        }

    def test_reject_needs_a_reason_and_hides_listings(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        url = f"/admin/sellers/{shop['SA'].id}/verification"
        refused = post(admin, url, {"decision": "rejected", "reason": "   "})
        assert refused.status_code == 400 and refused.json()["code"] == "reason_required"

        r = post(admin, url, {"decision": "rejected", "reason": "PAN does not match the business"})

        assert r.status_code == 200, r.text
        assert r.json()["listings_hidden"] == 2
        assert r.json()["seller"]["listings_shown"] == 0
        shown = admin.get(f"{API}/products/product-k1").json()
        assert [o for v in shown["variants"] for o in v["offers"]] == []
        profile = shop["SA"].seller_profile
        db_session.refresh(profile)
        assert profile.verification_status is SellerVerificationStatus.REJECTED
        [row] = audit_rows(db_session)
        assert row.details["reason"] == "PAN does not match the business"

    def test_verifying_again_keeps_listings_hidden(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        url = f"/admin/sellers/{shop['SA'].id}/verification"
        post(admin, url, {"decision": "rejected", "reason": "documents unclear"})

        r = post(admin, url, {"decision": "verified"})

        assert r.json()["seller"]["status"] == "verified"
        assert r.json()["seller"]["listings_shown"] == 0  # the seller chooses what to show

    def test_the_same_decision_twice_changes_nothing(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        r = post(admin, f"/admin/sellers/{shop['SA'].id}/verification", {"decision": "verified"})

        assert r.status_code == 200 and r.json()["changed"] is False
        assert audit_rows(db_session) == []

    def test_unknown_seller(self, admin: TestClient, shop: dict[str, Any]) -> None:
        for target in (uuid.uuid4(), shop["buyer"].id):
            r = post(admin, f"/admin/sellers/{target}/verification", {"decision": "verified"})
            assert r.status_code == 404 and r.json()["code"] == "seller_not_found"


# --- Disputes --------------------------------------------------------------------------------


class TestDisputes:
    def test_the_queue_explains_the_case(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop)

        page = admin.get(f"{API}/admin/disputes").json()

        assert page["total"] == 1
        case = page["items"][0]
        assert case["id"] == str(order.id) and case["origin"] == "at_door"
        assert case["held_paisa"] == TOTAL and case["cash_at_door_paisa"] == 0
        assert case["refund_to_buyer_paisa"] == TOTAL
        assert (case["release_to_seller_paisa"], case["commission_paisa"]) == (
            TOTAL - COMMISSION,
            COMMISSION,
        )
        assert case["seller_name"] == shop["SA"].seller_profile.business_name
        assert case["buyer_name"] == shop["buyer"].full_name
        assert case["delivery"]["wrong_codes"] == 5 and case["delivery"]["attempts"] == 1
        assert case["delivery"]["rider_name"] == shop["rider"].full_name
        assert "too many wrong attempts" in case["why"]

    def test_refund_returns_the_held_money(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop)

        r = post(
            admin,
            f"/admin/disputes/{order.id}/resolve",
            {"outcome": "refund", "reason": "Buyer says the parcel never came"},
            key="resolve-0001",
        )

        assert r.status_code == 200, r.text
        assert r.json()["status"] == "REFUNDED" and r.json()["action"] == "dispute_refunded"
        bal = escrow.balances(db_session, order.id)
        assert bal[A.ESCROW] == 0 and bal[A.BUYER] == 0 and bal[A.SELLER] == 0
        assert escrow.invariant_violations(db_session, order.id) == []
        [row] = audit_rows(db_session)
        assert row.details == {"reason": "Buyer says the parcel never came", "held_paisa": TOTAL}

    def test_release_pays_the_seller(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop)

        r = post(
            admin,
            f"/admin/disputes/{order.id}/resolve",
            {"outcome": "release", "reason": "Buyer confirmed by phone"},
            key="resolve-0002",
        )

        assert r.json()["status"] == "COMPLETED"
        bal = escrow.balances(db_session, order.id)
        assert bal[A.SELLER] == TOTAL - COMMISSION and bal[A.PLATFORM] == COMMISSION

    def test_cod_release_needs_the_cash(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop, cod=True)
        case = admin.get(f"{API}/admin/disputes").json()["items"][0]
        assert case["cash_at_door_paisa"] == TOTAL and case["refund_to_buyer_paisa"] == 0
        url = f"/admin/disputes/{order.id}/resolve"
        body = {"outcome": "release", "reason": "Buyer confirmed by phone"}

        refused = post(admin, url, body, key="resolve-0003")
        assert refused.status_code == 400 and refused.json()["code"] == "cash_not_confirmed"

        r = post(admin, url, {**body, "cash_collected": True}, key="resolve-0004")
        assert r.status_code == 200, r.text
        bal = escrow.balances(db_session, order.id)
        assert bal[A.SELLER] + bal[A.PLATFORM] == TOTAL and bal[A.COD_COLLECTED] == 0
        assert escrow.invariant_violations(db_session, order.id) == []

    def test_a_retry_acts_once_and_a_stale_decision_is_refused(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop)
        url = f"/admin/disputes/{order.id}/resolve"
        body = {"outcome": "refund", "reason": "Buyer says the parcel never came"}

        first = post(admin, url, body, key="resolve-0005")
        again = post(admin, url, body, key="resolve-0005")
        other = post(admin, url, {**body, "outcome": "release"}, key="resolve-0006")

        assert first.json() == again.json()
        assert other.status_code == 409 and other.json()["code"] == "not_disputed"
        assert len(audit_rows(db_session)) == 1

    def test_reason_and_key_are_required(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop)
        url = f"/admin/disputes/{order.id}/resolve"

        assert (
            post(admin, url, {"outcome": "refund", "reason": "ok"}, key="k-000007").status_code
            == 422
        )
        assert post(admin, url, {"outcome": "refund", "reason": "long enough"}).status_code == 422
        r = post(
            admin,
            f"/admin/disputes/{uuid.uuid4()}/resolve",
            {"outcome": "refund", "reason": "long enough"},
            key="k-000008",
        )
        assert r.status_code == 404


# --- Failed deliveries ------------------------------------------------------------------------


class TestFlaggedOrders:
    def test_failed_delivery_out_of_attempts(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = failed_three_times(db_session, shop)

        page = admin.get(f"{API}/admin/flagged-orders").json()

        [item] = page["items"]
        assert item["id"] == str(order.id)
        assert item["flags"] == ["failed_delivery", "out_of_attempts"]
        assert item["close_action"] == "refund"
        assert (
            item["delivery"]["failure_reason"] == "not_home" and item["delivery"]["attempts"] == 3
        )
        assert item["why"] == "not_home"

    def test_closing_refunds_and_restocks(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = failed_three_times(db_session, shop)
        kettle = db_session.get(Offer, shop["kettle"])
        assert kettle is not None
        db_session.refresh(kettle)
        stock = kettle.stock

        r = post(
            admin,
            f"/admin/flagged-orders/{order.id}/close",
            {"reason": "Buyer unreachable after three tries"},
            key="close-0001",
        )

        assert r.status_code == 200, r.text
        assert r.json()["status"] == "REFUNDED" and r.json()["action"] == "order_refunded"
        db_session.refresh(kettle)
        assert kettle.stock == stock + 1
        assert escrow.balances(db_session, order.id)[A.ESCROW] == 0
        assert admin.get(f"{API}/admin/flagged-orders").json()["items"] == []

    def test_closing_a_cod_order_cancels_it(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = failed_three_times(db_session, shop, cod=True)
        item = admin.get(f"{API}/admin/flagged-orders").json()["items"][0]
        assert item["close_action"] == "cancel"

        r = post(
            admin,
            f"/admin/flagged-orders/{order.id}/close",
            {"reason": "Wrong address three times"},
            key="close-0002",
        )

        assert r.json()["status"] == "CANCELLED" and r.json()["action"] == "order_cancelled"

    def test_only_a_failed_delivery_can_be_closed(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = place(db_session, shop)

        r = post(
            admin,
            f"/admin/flagged-orders/{order.id}/close",
            {"reason": "testing it"},
            key="close-0003",
        )

        assert r.status_code == 409 and r.json()["code"] == "not_failed_delivery"

    def test_high_risk_orders_on_their_way_are_listed(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = place(db_session, shop, cod=True)
        db_session.execute(
            text(
                "UPDATE orders SET risk_level = 'high', risk_score = 0.7, risk_model = 'test',"
                ' risk_reasons = \'["previous_failed_deliveries", "guest_checkout"]\''
                " WHERE id = :id"
            ),
            {"id": order.id},
        )
        db_session.commit()

        [item] = admin.get(f"{API}/admin/flagged-orders").json()["items"]

        assert item["flags"] == ["high_cod_risk"] and item["close_action"] is None
        assert item["risk_level"] == "high" and item["risk_fallback"] is False
        assert item["risk_reasons"] == ["previous_failed_deliveries", "guest_checkout"]


# --- Audit log -------------------------------------------------------------------------------


class TestAuditLog:
    def test_newest_first_with_labels_and_filter(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = disputed_at_door(db_session, shop)
        post(
            admin,
            f"/admin/sellers/{shop['SB'].id}/verification",
            {"decision": "rejected", "reason": "documents unclear"},
        )
        post(
            admin,
            f"/admin/disputes/{order.id}/resolve",
            {"outcome": "refund", "reason": "Buyer says it never came"},
            key="resolve-0009",
        )

        page = admin.get(f"{API}/admin/audit-log").json()

        assert [e["action"] for e in page["items"]] == ["dispute_refunded", "seller_rejected"]
        assert page["items"][0]["label"] == order.number
        assert page["items"][1]["label"] == shop["SB"].seller_profile.business_name
        assert page["items"][0]["actor_name"] == shop["admin"].full_name
        only = admin.get(f"{API}/admin/audit-log", params={"entity_type": "seller"}).json()
        assert [e["action"] for e in only["items"]] == ["seller_rejected"]

    def test_rows_cannot_be_changed(
        self, admin: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        post(
            admin,
            f"/admin/sellers/{shop['SB'].id}/verification",
            {"decision": "rejected", "reason": "documents unclear"},
        )

        with pytest.raises(DBAPIError):
            db_session.execute(text("UPDATE audit_logs SET action = 'nothing'"))
        db_session.rollback()
        with pytest.raises(DBAPIError):
            db_session.execute(text("DELETE FROM audit_logs"))
        db_session.rollback()


MODELS: dict[str, Any] = {
    "models": [
        {
            "name": "forecast",
            "version": "1.0.0",
            "trained_at": "2026-12-09T16:07:16+00:00",
            "run_id": "forecast-1.0.0-c6480c80",
            "label": "synthetic data: shows the method works, not real-world accuracy",
            "test": {"mae": 1.49, "rmse": 3.34},
            "baseline_test": {"mae": 1.92, "rmse": 4.4},
        }
    ]
}


class TestModelMetrics:
    def test_admins_see_each_model_against_its_baseline(
        self, admin: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        calls: list[str] = []

        def get_json(path: str, *, timeout_ms: int) -> dict[str, Any]:
            calls.append(path)
            return MODELS

        monkeypatch.setattr(ml, "get_json", get_json)
        body = admin.get(f"{API}/admin/models").json()
        assert calls == ["/v1/models"]
        assert body["available"] is True
        [model] = body["models"]
        assert model["test"]["mae"] < model["baseline_test"]["mae"]
        assert model["label"].startswith("synthetic data")

    @pytest.mark.parametrize("reply", [ml.MlUnavailable("down"), {"models": [{"name": "x"}]}, {}])
    def test_without_the_ml_service_the_page_says_so(
        self, admin: TestClient, monkeypatch: pytest.MonkeyPatch, reply: Any
    ) -> None:
        def get_json(path: str, *, timeout_ms: int) -> dict[str, Any]:
            if isinstance(reply, Exception):
                raise reply
            return reply  # type: ignore[no-any-return]

        monkeypatch.setattr(ml, "get_json", get_json)
        assert admin.get(f"{API}/admin/models").json() == {"available": False, "models": []}

    def test_only_admins(self, as_user: Callable[..., TestClient], shop: dict[str, Any]) -> None:
        buyer = as_user(shop["buyer"], DEFAULT_PASSWORD)
        assert buyer.get(f"{API}/admin/models").status_code == 403
