# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Account settings and privacy (M4, ADR 0024)."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.checkout.models import Address
from app.modules.escrow.models import Checkout, OrderStatus
from app.modules.notifications import service as notifications_service
from app.modules.reviews.models import Review
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user
from tests.integration.test_orders import ADDRESS
from tests.integration.test_reviews import as_user, buy, named, shop, write  # noqa: F401

API = "/api/v1"
NEW_PASSWORD = "lokta-paper-kettle-77"


def post(c: TestClient, path: str, body: dict[str, Any]) -> Any:
    return c.post(f"{API}{path}", json=body, headers=csrf_headers(c))


@pytest.fixture
def buyer(db_session: Session) -> User:
    return named(db_session, "Maya Gurung")


@pytest.fixture
def me(buyer: User, as_user: Callable[[User], TestClient]) -> TestClient:
    return as_user(buyer)


class TestProfile:
    def test_name_and_phone_can_change(self, me: TestClient) -> None:
        r = me.patch(
            f"{API}/auth/me",
            json={"full_name": "  Maya Thapa ", "phone": "9812345678"},
            headers=csrf_headers(me),
        )
        assert r.status_code == 200, r.text
        assert (r.json()["full_name"], r.json()["phone"]) == ("Maya Thapa", "9812345678")
        cleared = me.patch(f"{API}/auth/me", json={"clear_phone": True}, headers=csrf_headers(me))
        assert cleared.json()["phone"] is None

    def test_bad_values_are_refused(self, me: TestClient) -> None:
        for body in ({"phone": "12345"}, {"full_name": "M"}):
            assert (
                me.patch(f"{API}/auth/me", json=body, headers=csrf_headers(me)).status_code == 422
            )

    def test_guests_cannot_change_a_profile(self, client: TestClient) -> None:
        assert client.patch(f"{API}/auth/me", json={"full_name": "Hari"}).status_code == 401


class TestPasswordChange:
    def test_the_current_password_must_be_right(self, me: TestClient) -> None:
        r = post(
            me, "/auth/password/change", {"current_password": "nope", "new_password": NEW_PASSWORD}
        )
        assert r.status_code == 400
        assert r.json()["code"] == "wrong_password"

    def test_a_weak_new_password_is_refused(self, me: TestClient) -> None:
        r = post(
            me,
            "/auth/password/change",
            {"current_password": DEFAULT_PASSWORD, "new_password": "password123"},
        )
        assert r.json()["code"] == "weak_password"

    def test_other_browsers_are_signed_out_and_this_one_stays(
        self, buyer: User, as_user: Callable[[User], TestClient], app: FastAPI
    ) -> None:
        here, elsewhere = as_user(buyer), as_user(buyer)
        r = post(
            here,
            "/auth/password/change",
            {"current_password": DEFAULT_PASSWORD, "new_password": NEW_PASSWORD},
        )
        assert r.status_code == 200, r.text
        assert here.get(f"{API}/auth/me").status_code == 200
        assert elsewhere.get(f"{API}/auth/me").status_code == 401
        fresh = TestClient(app)
        assert (
            fresh.post(
                f"{API}/auth/login", json={"email": buyer.email, "password": DEFAULT_PASSWORD}
            ).status_code
            == 401
        )
        login(fresh, buyer, NEW_PASSWORD)

    def test_an_account_without_a_password_has_none_to_change(
        self, buyer: User, me: TestClient, db_session: Session
    ) -> None:
        buyer.password_hash = None  # signs in with Google or a phone code
        db_session.commit()
        r = post(
            me, "/auth/password/change", {"current_password": "x", "new_password": NEW_PASSWORD}
        )
        assert r.status_code == 409
        assert r.json()["code"] == "no_password"


class TestNotificationSettings:
    def test_a_message_can_be_kept_in_the_app_only(
        self, me: TestClient, buyer: User, db_session: Session
    ) -> None:
        items = me.get(f"{API}/auth/me/notifications").json()["items"]
        assert {"kind": "order_shipped", "outside_app": True} in items
        assert all(i["outside_app"] for i in items)
        r = me.put(
            f"{API}/auth/me/notifications",
            json={
                "items": [
                    {"kind": "order_shipped", "outside_app": False},
                    {"kind": "nope", "outside_app": False},
                ]
            },
            headers=csrf_headers(me),
        )
        assert {"kind": "order_shipped", "outside_app": False} in r.json()["items"]
        assert all(i["kind"] != "nope" for i in r.json()["items"])

        db_session.refresh(buyer)
        seller = make_user(db_session, UserRole.SELLER)
        change = notifications_service.OrderChange(
            transition="T7",
            order_id=None,  # type: ignore[arg-type]
            number="CM-000001-1",
            buyer_id=buyer.id,
            seller_id=seller.id,
            actor_id=seller.id,
        )
        made = notifications_service.order_changed(db_session, change)
        assert [n.kind for n in made] == ["buyer.order_shipped"]  # still in the app list
        assert db_session.info.get("notifications_outbox", []) == []  # but not sent
        db_session.rollback()

    def test_sellers_see_seller_messages(
        self, as_user: Callable[[User], TestClient], db_session: Session
    ) -> None:
        c = as_user(make_user(db_session, UserRole.SELLER))
        kinds = {i["kind"] for i in c.get(f"{API}/auth/me/notifications").json()["items"]}
        assert "new_order" in kinds and "order_shipped" not in kinds


class TestExport:
    def test_the_export_holds_my_rows_only_once_an_hour(
        self,
        me: TestClient,
        buyer: User,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
    ) -> None:
        post(me, "/addresses", {**ADDRESS, "is_default": True})
        buy(db_session, shop, buyer)
        assert write(me).status_code == 201
        other = named(db_session, "Hari Thapa")
        buy(db_session, shop, other)
        assert (
            write(as_user(other), {"rating": 2, "body": "Not for me at all, sadly."}).status_code
            == 201
        )

        r = me.get(f"{API}/auth/me/export")
        assert r.status_code == 200, r.text
        assert "attachment" in r.headers["content-disposition"]
        data = r.json()
        assert data["profile"]["email"] == buyer.email
        assert [a["landmark"] for a in data["addresses"]] == [ADDRESS["landmark"]]
        assert len(data["orders"]) == 1 and data["orders"][0]["role"] == "buyer"
        assert [rv["rating"] for rv in data["reviews"]] == [5]
        assert me.get(f"{API}/auth/me/export").status_code == 429


class TestDeleteAccount:
    def delete(self, c: TestClient, **body: Any) -> Any:
        return post(
            c, "/auth/me/delete", {"confirm": "DELETE", "password": DEFAULT_PASSWORD, **body}
        )

    def test_the_word_and_password_are_checked(self, me: TestClient) -> None:
        assert self.delete(me, confirm="delete").json()["code"] == "confirm_word"
        assert self.delete(me, password="wrong").json()["code"] == "wrong_password"

    def test_not_while_an_order_is_on_its_way(
        self, me: TestClient, buyer: User, db_session: Session, shop: dict[str, Any]
    ) -> None:
        buy(db_session, shop, buyer, status=OrderStatus.SHIPPED)
        r = self.delete(me)
        assert r.status_code == 409 and r.json()["code"] == "orders_in_progress"

    def test_the_account_is_erased_and_its_orders_and_reviews_stay(
        self,
        me: TestClient,
        buyer: User,
        db_session: Session,
        shop: dict[str, Any],
        app: FastAPI,
    ) -> None:
        email = buyer.email
        post(me, "/addresses", {**ADDRESS, "is_default": True})
        order = buy(db_session, shop, buyer)
        assert write(me).status_code == 201

        r = self.delete(me)
        assert r.status_code == 204, r.text
        assert me.get(f"{API}/auth/me").status_code == 401
        fresh = TestClient(app)
        assert (
            fresh.post(
                f"{API}/auth/login", json={"email": email, "password": DEFAULT_PASSWORD}
            ).status_code
            == 401
        )

        db_session.expire_all()
        user = db_session.get(User, buyer.id)
        assert user is not None
        assert (user.full_name, user.email, user.phone, user.password_hash) == (
            "Deleted user",
            None,
            None,
            None,
        )
        assert db_session.scalars(select(Address).where(Address.user_id == buyer.id)).all() == []
        checkout = db_session.get(Checkout, order.checkout_id)
        assert checkout is not None
        assert checkout.address_snapshot == {
            "recipient_name": "Deleted user",
            "district": "Lalitpur",
        }
        review = db_session.scalar(select(Review).where(Review.buyer_id == buyer.id))
        assert review is not None
        listed = fresh.get(f"{API}/products/product-k1/reviews").json()["items"]
        assert [i["author_name"] for i in listed] == ["Deleted user"]

    def test_staff_accounts_cannot_delete_themselves(
        self, as_user: Callable[[User], TestClient], db_session: Session
    ) -> None:
        admin = as_user(make_user(db_session, UserRole.ADMIN))
        r = self.delete(admin)
        assert r.status_code == 403 and r.json()["code"] == "staff_account"

    def test_a_seller_with_open_orders_cannot_leave(
        self, as_user: Callable[[User], TestClient], db_session: Session, shop: dict[str, Any]
    ) -> None:
        buy(db_session, shop, named(db_session, "Hari Thapa"), status=OrderStatus.SHIPPED)
        seller = as_user(shop["SA"])
        r = self.delete(seller)
        assert r.status_code == 409 and r.json()["code"] == "orders_in_progress"
