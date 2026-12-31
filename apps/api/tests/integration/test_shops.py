# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Shop pages, seller replies to reviews and the policy figures (M5)."""

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.users.models import SellerVerificationStatus, User
from app.modules.users.service import SellerDetails, UserRole, create_user
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, buy, named, shop, write  # noqa: F401

API = "/api/v1"


def slug_of(shop: dict[str, Any]) -> str:
    return str(shop["SA"].seller_profile.slug)


class TestShopPage:
    def test_a_new_shop_has_no_record_yet(self, client: TestClient, shop: dict[str, Any]) -> None:
        r = client.get(f"{API}/shops/{slug_of(shop)}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["name"] == shop["SA"].seller_profile.business_name
        assert body["orders_completed"] == 0
        assert body["record"] is None
        assert body["rating_average"] is None
        assert "email" not in body and "phone" not in body

    def test_the_rating_comes_from_reviews_of_this_sellers_sales(
        self,
        client: TestClient,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
    ) -> None:
        for name, stars in (("Maya Gurung", 5), ("Hari Thapa", 4)):
            buyer = named(db_session, name)
            buy(db_session, shop, buyer)
            assert (
                write(
                    as_user(buyer), {"rating": stars, "body": "Honest words, honestly."}
                ).status_code
                == 201
            )
        body = client.get(f"{API}/shops/{slug_of(shop)}").json()
        assert (body["rating_average"], body["rating_count"]) == (4.5, 2)

    def test_a_verified_shop_shows_its_registration(
        self, client: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        profile = shop["SA"].seller_profile
        profile.verification_status = SellerVerificationStatus.VERIFIED
        profile.vat_registered = True
        db_session.commit()

        body = client.get(f"{API}/shops/{slug_of(shop)}").json()

        assert body["pan_vat_number"] == profile.pan_vat_number
        assert body["vat_registered"] is True

    def test_a_number_nobody_checked_stays_private(
        self, client: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        shop["SA"].seller_profile.verification_status = SellerVerificationStatus.PENDING
        db_session.commit()

        body = client.get(f"{API}/shops/{slug_of(shop)}").json()

        assert body["verified"] is False
        assert body["pan_vat_number"] is None
        assert body["vat_registered"] is False

    def test_listings_and_links(self, client: TestClient, shop: dict[str, Any]) -> None:
        slug = slug_of(shop)
        items = client.get(f"{API}/products", params={"seller": slug}).json()["items"]
        assert {i["slug"] for i in items} == {"product-k1", "product-s1"}
        assert client.get(f"{API}/products", params={"seller": "no-such-shop"}).status_code == 404
        offer = client.get(f"{API}/products/product-k1").json()["variants"][0]["offers"][0]
        assert offer["seller_slug"] == slug

    def test_unknown_and_deleted_shops_are_not_found(
        self, client: TestClient, db_session: Session, shop: dict[str, Any]
    ) -> None:
        assert client.get(f"{API}/shops/nobody-here").status_code == 404
        shop["SA"].deleted_at = datetime.now(UTC)
        db_session.commit()
        assert client.get(f"{API}/shops/{slug_of(shop)}").status_code == 404

    def test_two_shops_with_one_name_get_different_addresses(self, db_session: Session) -> None:
        made = [
            create_user(
                db_session,
                email=f"twin{n}@example.com",
                password="correct-horse-battery",
                full_name="Twin Seller",
                role=UserRole.SELLER,
                seller=SellerDetails("Hamro Juta Pasal", f"90000000{n}"),
            )
            for n in (1, 2)
        ]
        db_session.commit()
        assert [u.seller_profile.slug for u in made] == ["hamro-juta-pasal", "hamro-juta-pasal-2"]  # type: ignore[union-attr]


class TestSellerReplies:
    def test_the_seller_replies_and_buyers_see_it(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        client: TestClient,
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        buy(db_session, shop, buyer)
        review = write(as_user(buyer)).json()
        seller = as_user(shop["SA"])
        listed = seller.get(f"{API}/seller/reviews").json()
        assert [i["id"] for i in listed["items"]] == [review["id"]]
        assert listed["items"][0]["product_slug"] == "product-k1"

        url = f"{API}/seller/reviews/{review['id']}/reply"
        r = seller.put(url, json={"body": "Thank you, Maya!"}, headers=csrf_headers(seller))
        assert r.status_code == 200, r.text
        edited = seller.put(url, json={"body": "Thank you, Maya."}, headers=csrf_headers(seller))
        assert edited.json()["seller_reply"]["body"] == "Thank you, Maya."

        shown = client.get(f"{API}/products/product-k1/reviews").json()["items"][0]["seller_reply"]
        assert shown["body"] == "Thank you, Maya."
        assert shown["shop_name"] == shop["SA"].seller_profile.business_name

    def test_only_the_reviews_seller_may_reply(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        buy(db_session, shop, buyer)
        c = as_user(buyer)
        review = write(c).json()
        url = f"{API}/seller/reviews/{review['id']}/reply"
        other = as_user(make_user(db_session, UserRole.SELLER))
        assert (
            other.put(url, json={"body": "Not mine"}, headers=csrf_headers(other)).status_code
            == 404
        )
        assert c.put(url, json={"body": "Me again"}, headers=csrf_headers(c)).status_code == 403
        seller = as_user(shop["SA"])
        assert (
            seller.put(url, json={"body": "x" * 1001}, headers=csrf_headers(seller)).status_code
            == 422
        )


class TestPolicies:
    @pytest.mark.parametrize(
        ("codes", "emails", "phone_sign_in", "password_reset", "real_emails"),
        [
            ("console", "smtp", True, True, False),
            ("order_page", "log", False, False, False),
            ("order_page", "resend", False, True, True),
        ],
    )
    def test_only_what_can_reach_somebody_is_offered(
        self,
        client: TestClient,
        monkeypatch: pytest.MonkeyPatch,
        codes: str,
        emails: str,
        phone_sign_in: bool,
        password_reset: bool,
        real_emails: bool,
    ) -> None:
        monkeypatch.setattr(get_settings(), "otp_sender", codes)
        monkeypatch.setattr(get_settings(), "email_sender", emails)
        body = client.get(f"{API}/site/policies").json()
        assert body["phone_sign_in"] is phone_sign_in
        assert body["password_reset"] is password_reset
        assert body["real_emails"] is real_emails

    def test_the_figures_come_from_the_settings(self, client: TestClient) -> None:
        body = client.get(f"{API}/site/policies").json()
        assert body["return_window_days"] == 7
        assert body["return_answer_days"] == 3
        assert body["return_collect_days"] == 7
        assert body["payment_timeout_minutes"] == 30
        assert [z["zone"] for z in body["delivery_zones"]] == ["local", "city", "hill", "remote"]
        assert body["delivery_zones"][-1]["cod_allowed"] is False
