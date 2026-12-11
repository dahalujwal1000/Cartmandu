"""Coupons (ADR 0015): admin management, the checkout quote, placing orders, usage rules and
the ledger, where Cartmandu's promotion account pays the discount so sellers get full price."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.admin.models import AuditLog
from app.modules.checkout import service as checkout_service
from app.modules.checkout.models import Coupon, CouponKind
from app.modules.escrow import service as escrow
from app.modules.escrow.models import Checkout, LedgerAccount, OrderStatus, PaymentMethod
from app.modules.users.service import UserRole
from tests.factories.users import login, make_user
from tests.integration.test_escrow import FEE, PRICE, QTY, World, move, rider_facts, world
from tests.integration.test_orders import ADDRESS, add, headers, offers, place

__all__ = ["offers", "world"]  # fixtures used by the tests below

API = "/api/v1"
A = LedgerAccount
S = OrderStatus
NOW = datetime.now(UTC)


def coupon(session: Session, code: str = "DASHAIN10", **overrides: Any) -> Coupon:
    admin = make_user(session, UserRole.ADMIN)
    spec: dict[str, Any] = {
        "code": code,
        "kind": CouponKind.PERCENT,
        "value": 10,
        "max_discount_paisa": None,
        "min_order_paisa": 0,
        "valid_from": NOW - timedelta(days=1),
        "valid_to": None,
        "max_uses": None,
        "once_per_shopper": True,
        "first_order_only": False,
    } | overrides
    created = checkout_service.create_coupon(session, admin.id, checkout_service.CouponSpec(**spec))
    session.commit()
    return created


def quote(client: TestClient, code: str | None, address: dict[str, Any] = ADDRESS) -> Any:
    body: dict[str, Any] = {"address": address, "coupon_code": code}
    r = client.post(f"{API}/checkout/quote", json=body, headers=headers(client))
    assert r.status_code == 200, r.text
    return r.json()


def cancel_all(session: Session, checkout_id: str) -> None:
    found = session.get(Checkout, uuid.UUID(checkout_id))
    assert found is not None
    for order in found.orders:
        escrow.transition(
            session,
            order.id,
            S.CANCELLED,
            actor=escrow.Actor(escrow.ActorRole.BUYER, order.buyer_id),
            idempotency_key=f"cancel-{order.id}",
        )


# --- Admin ------------------------------------------------------------------------------------


class TestAdmin:
    def test_admin_creates_lists_and_switches_off_a_coupon(
        self, client: TestClient, db_session: Session
    ) -> None:
        login(client, make_user(db_session, UserRole.ADMIN))
        body = {
            "code": " welcome-50 ",
            "kind": "fixed",
            "value": 5_000,
            "min_order_paisa": 100_000,
            "max_uses": 100,
            "first_order_only": True,
        }
        r = client.post(f"{API}/admin/coupons", json=body, headers=headers(client))
        assert r.status_code == 201, r.text
        made = r.json()
        assert made["code"] == "WELCOME-50" and made["uses"] == 0 and made["active"]
        assert made["once_per_shopper"] is True  # the default

        again = client.post(f"{API}/admin/coupons", json=body, headers=headers(client))
        assert again.status_code == 409 and again.json()["code"] == "coupon_code_taken"

        listed = client.get(f"{API}/admin/coupons").json()
        assert [c["code"] for c in listed["items"]] == ["WELCOME-50"]

        r = client.patch(
            f"{API}/admin/coupons/{made['id']}",
            json={"active": False, "max_uses": None},
            headers=headers(client),
        )
        assert r.status_code == 200, r.text
        assert r.json()["active"] is False and r.json()["max_uses"] is None

        actions = db_session.scalars(
            select(AuditLog.action).where(AuditLog.entity_type == "coupon")
        ).all()
        assert sorted(actions) == ["coupon_created", "coupon_updated"]
        log = client.get(f"{API}/admin/audit-log", params={"entity_type": "coupon"}).json()
        assert {e["label"] for e in log["items"]} == {"WELCOME-50"}

    @pytest.mark.parametrize(
        "body",
        [
            {"code": "BIG", "kind": "percent", "value": 10},  # code too short
            {"code": "TOO_MUCH", "kind": "percent", "value": 10},  # underscore
            {"code": "HALFPLUS", "kind": "percent", "value": 101},
            {"code": "CAPFIXED", "kind": "fixed", "value": 5_000, "max_discount_paisa": 100},
            {"code": "HUGEFIXED", "kind": "fixed", "value": 10_000_001},
            {
                "code": "BACKWARDS",
                "kind": "percent",
                "value": 5,
                "valid_from": "2026-12-20T00:00:00+05:45",
                "valid_to": "2026-12-10T00:00:00+05:45",
            },
        ],
    )
    def test_refuses_bad_coupons(
        self, client: TestClient, db_session: Session, body: dict[str, Any]
    ) -> None:
        login(client, make_user(db_session, UserRole.ADMIN))
        r = client.post(f"{API}/admin/coupons", json=body, headers=headers(client))
        assert r.status_code == 422, r.text

    def test_end_before_the_default_start_is_refused(
        self, client: TestClient, db_session: Session
    ) -> None:
        login(client, make_user(db_session, UserRole.ADMIN))
        past = (NOW - timedelta(days=1)).isoformat()
        body = {"code": "LATE", "kind": "percent", "value": 5, "valid_to": past}
        r = client.post(f"{API}/admin/coupons", json=body, headers=headers(client))
        assert r.status_code == 400 and r.json()["code"] == "coupon_window"

    def test_patch_checks_the_window_and_the_coupon(
        self, client: TestClient, db_session: Session
    ) -> None:
        made = coupon(db_session)
        login(client, make_user(db_session, UserRole.ADMIN))
        early = (NOW - timedelta(days=2)).isoformat()
        r = client.patch(
            f"{API}/admin/coupons/{made.id}", json={"valid_to": early}, headers=headers(client)
        )
        assert r.status_code == 400 and r.json()["code"] == "coupon_window"
        r = client.patch(
            f"{API}/admin/coupons/{uuid.uuid4()}", json={"active": False}, headers=headers(client)
        )
        assert r.status_code == 404 and r.json()["code"] == "coupon_not_found"

    def test_only_admins_manage_coupons(self, client: TestClient, db_session: Session) -> None:
        login(client, make_user(db_session, UserRole.SELLER))
        r = client.post(
            f"{API}/admin/coupons",
            json={"code": "SELLER10", "kind": "percent", "value": 10},
            headers=headers(client),
        )
        assert r.status_code == 403
        assert client.get(f"{API}/admin/coupons").status_code == 403


# --- Quote ------------------------------------------------------------------------------------


class TestQuote:
    def test_percent_coupon_splits_across_sellers_and_leaves_delivery_alone(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        coupon(db_session, value=10)
        add(client, offers["O1"])  # Rs 2,000 + Rs 100 delivery, seller A
        add(client, offers["O2"])  # Rs 5,000, free delivery, seller B

        q = quote(client, " dashain10 ")

        assert q["coupon"] == {
            "code": "DASHAIN10",
            "applied": True,
            "reason": None,
            "discount_paisa": 70_000,
            "min_order_paisa": None,
        }
        assert q["discount_paisa"] == 70_000
        assert q["total_paisa"] == 700_000 + 10_000 - 70_000
        assert [s["discount_paisa"] for s in q["shipments"]] == [20_000, 50_000]

    def test_cap_and_fixed(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        coupon(db_session, "CAPPED", value=50, max_discount_paisa=30_000)
        coupon(db_session, "FLAT200", kind=CouponKind.FIXED, value=20_000)
        add(client, offers["O1"])
        assert quote(client, "CAPPED")["discount_paisa"] == 30_000
        assert quote(client, "FLAT200")["discount_paisa"] == 20_000

    @pytest.mark.parametrize(
        ("overrides", "reason"),
        [
            ({"active": False}, "not_found"),
            ({"valid_from": NOW + timedelta(days=1)}, "not_started"),
            (
                {"valid_from": NOW - timedelta(days=9), "valid_to": NOW - timedelta(days=1)},
                "expired",
            ),
            ({"min_order_paisa": 300_000}, "min_order"),
        ],
    )
    def test_reasons_a_coupon_does_not_apply(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        overrides: dict[str, Any],
        reason: str,
    ) -> None:
        active = overrides.pop("active", True)
        made = coupon(db_session, **overrides)
        made.active = active
        db_session.commit()
        add(client, offers["O1"])

        q = quote(client, "DASHAIN10")

        assert q["coupon"]["applied"] is False and q["coupon"]["reason"] == reason
        assert q["discount_paisa"] == 0 and q["total_paisa"] == 210_000
        if reason == "min_order":
            assert q["coupon"]["min_order_paisa"] == 300_000

    def test_unknown_code(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        add(client, offers["O1"])
        assert quote(client, "NOPE")["coupon"]["reason"] == "not_found"

    def test_no_code_no_coupon(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        add(client, offers["O1"])
        assert quote(client, None)["coupon"] is None
        assert quote(client, "   ")["coupon"] is None


# --- Placing orders ---------------------------------------------------------------------------


class TestPlacing:
    def test_discount_is_stored_on_the_checkout_and_its_orders(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        made = coupon(db_session)
        add(client, offers["O1"])
        add(client, offers["O2"])

        r = place(client, body={"address": ADDRESS, "coupon_code": "dashain10"})

        assert r.status_code == 201, r.text
        assert r.json()["total_paisa"] == 710_000 - 70_000
        found = db_session.get(Checkout, uuid.UUID(r.json()["checkout_id"]))
        assert found is not None
        assert found.coupon_id == made.id and found.coupon_code == "DASHAIN10"
        assert found.discount_paisa == 70_000
        # Each order's share, whichever order the checkout's orders load in (seller ids are
        # random, so which seller comes first is not fixed).
        assert sorted((o.discount_paisa, o.total_paisa) for o in found.orders) == [
            (20_000, 190_000),
            (50_000, 450_000),
        ]
        for order in found.orders:
            assert escrow.invariant_violations(db_session, order.id) == []

    def test_once_per_shopper_counts_the_phone_and_gives_cancelled_uses_back(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        coupon(db_session)
        body = {"address": ADDRESS, "coupon_code": "DASHAIN10"}
        add(client, offers["O1"])
        first = place(client, body=body)
        assert first.status_code == 201, first.text

        add(client, offers["O1"])
        assert quote(client, "DASHAIN10")["coupon"]["reason"] == "already_used"
        # The buyer saw the discount a moment ago, but it is gone now: nothing is placed.
        r = place(client, body=body, expected=210_000 - 20_000)
        assert r.status_code == 409 and r.json()["code"] == "coupon_not_applicable"

        other_phone = {**ADDRESS, "phone": "9800000099"}
        assert quote(client, "DASHAIN10", other_phone)["coupon"]["applied"] is True

        cancel_all(db_session, first.json()["checkout_id"])
        assert quote(client, "DASHAIN10")["coupon"]["applied"] is True

    def test_signed_in_buyer_is_one_shopper_whatever_the_phone(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        coupon(db_session)
        login(client, make_user(db_session))
        add(client, offers["O1"])
        assert (
            place(client, body={"address": ADDRESS, "coupon_code": "DASHAIN10"}).status_code == 201
        )

        add(client, offers["O1"])
        other_phone = {**ADDRESS, "phone": "9800000099"}
        assert quote(client, "DASHAIN10", other_phone)["coupon"]["reason"] == "already_used"

    def test_total_use_limit(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        made = coupon(db_session, max_uses=1)
        add(client, offers["O1"])
        assert (
            place(client, body={"address": ADDRESS, "coupon_code": "DASHAIN10"}).status_code == 201
        )

        add(client, offers["O1"])
        other_phone = {**ADDRESS, "phone": "9800000099"}
        assert quote(client, "DASHAIN10", other_phone)["coupon"]["reason"] == "used_up"
        assert escrow.coupon_use_counts(db_session, [made.id]) == {made.id: 1}

    def test_reuse_allowed_when_not_once_per_shopper(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        coupon(db_session, once_per_shopper=False)
        for _ in range(2):
            add(client, offers["O1"])
            r = place(client, body={"address": ADDRESS, "coupon_code": "DASHAIN10"})
            assert r.status_code == 201, r.text

    def test_first_order_only(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        coupon(db_session, "WELCOME", first_order_only=True)
        add(client, offers["O1"])
        assert quote(client, "WELCOME")["coupon"]["applied"] is True
        assert place(client).status_code == 201  # an order without the coupon

        add(client, offers["O1"])
        assert quote(client, "WELCOME")["coupon"]["reason"] == "first_order_only"
        new_phone = {**ADDRESS, "phone": "9800000077"}
        assert quote(client, "WELCOME", new_phone)["coupon"]["applied"] is True


# --- Ledger -----------------------------------------------------------------------------------

GROSS = PRICE * QTY + FEE  # what the seller is paid on, Rs 5,100
DISCOUNT = 50_000  # Rs 500 coupon
PAID = GROSS - DISCOUNT


def place_discounted(w: World, method: PaymentMethod) -> Any:
    checkout = escrow.create_checkout(
        w.session,
        escrow.NewCheckout(
            buyer_id=w.buyer.user_id,  # type: ignore[arg-type]
            guest_token_hash=None,
            idempotency_key=f"test-{uuid.uuid4()}",
            address={"district": "Lalitpur", "phone": "9800000002"},
            payment_method=method,
            orders=[
                escrow.NewOrder(
                    seller_id=w.seller.user_id,  # type: ignore[arg-type]
                    ships_from_district="Kathmandu",
                    subtotal_paisa=PRICE * QTY,
                    delivery_fee_paisa=FEE,
                    discount_paisa=DISCOUNT,
                    earliest_date=date(2026, 12, 9),
                    latest_date=date(2026, 12, 10),
                    risk_level=None,
                    items=[
                        escrow.NewItem(
                            offer_id=w.offer_id,
                            product_slug="e1",
                            name_en="Test product",
                            name_ne=None,
                            variant_attributes={},
                            image=None,
                            unit_price_paisa=PRICE,
                            quantity=QTY,
                        )
                    ],
                )
            ],
        ),
    )
    w.session.commit()
    order = checkout.orders[0]
    assert order.total_paisa == PAID
    return order


def deliver(w: World, order: Any) -> Any:
    move(w, order, S.SHIPPED, w.seller, **rider_facts(w))
    move(w, order, S.DELIVERED_AWAITING_OTP, w.rider, **rider_facts(w))
    return move(
        w,
        order,
        S.COMPLETED,
        w.rider,
        otp_verified=True,
        cod_cash_collected=True,
        **rider_facts(w),
    )


class TestLedger:
    def test_prepaid_seller_is_paid_in_full_from_buyer_and_promotion(self, world: World) -> None:
        order = place_discounted(world, PaymentMethod.ESEWA)
        move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=PAID)
        deliver(world, order)

        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == -PAID
        assert bal[A.PROMOTION] == -DISCOUNT
        assert bal[A.PLATFORM] == 25_500  # 5% of the full Rs 5,100
        assert bal[A.SELLER] == GROSS - 25_500

    def test_cod_rider_collects_the_discounted_total(self, world: World) -> None:
        order = deliver(world, place_discounted(world, PaymentMethod.COD))
        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == -PAID and bal[A.COD_COLLECTED] == 0
        assert bal[A.SELLER] + bal[A.PLATFORM] == GROSS and bal[A.PROMOTION] == -DISCOUNT

    def test_refund_after_completion_returns_the_coupon_share_to_promotion(
        self, world: World
    ) -> None:
        order = place_discounted(world, PaymentMethod.ESEWA)
        move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=PAID)
        deliver(world, order)
        move(world, order, S.DISPUTED, world.buyer, reason="item damaged")
        move(world, order, S.REFUNDED, world.admin, reason="damaged on arrival")

        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == 0 and bal[A.PROMOTION] == 0
        assert bal[A.SELLER] == 0 and bal[A.PLATFORM] == 0

    def test_dispute_after_completion_released_again_does_not_pay_promotion_twice(
        self, world: World
    ) -> None:
        order = place_discounted(world, PaymentMethod.ESEWA)
        move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=PAID)
        deliver(world, order)
        move(world, order, S.DISPUTED, world.buyer, reason="item damaged")
        move(world, order, S.COMPLETED, world.admin, reason="photos show it arrived intact")
        assert escrow.balances(world.session, order.id)[A.PROMOTION] == -DISCOUNT

    def test_refund_before_delivery_never_touches_promotion(self, world: World) -> None:
        order = place_discounted(world, PaymentMethod.ESEWA)
        move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=PAID)
        move(world, order, S.REFUNDED, world.seller, reason="out of stock")
        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == 0 and bal[A.PROMOTION] == 0


def test_seller_sees_the_full_sale_value(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    from app.modules.sellers import service as sellers_service

    coupon(db_session)
    add(client, offers["O1"])
    r = place(client, body={"address": ADDRESS, "coupon_code": "DASHAIN10"})
    assert r.status_code == 201, r.text
    found = db_session.get(Checkout, uuid.UUID(r.json()["checkout_id"]))
    assert found is not None
    seller_id = found.orders[0].seller_id
    view = sellers_service.list_orders(db_session, seller_id).items[0]
    assert view.total_paisa == 210_000  # not the Rs 1,890 the buyer paid
