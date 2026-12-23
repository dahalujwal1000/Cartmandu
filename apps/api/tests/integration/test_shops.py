# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Shop pages, seller replies to reviews and the policy figures (M5)."""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, Order, OrderStatus
from app.modules.users.models import User
from app.modules.users.service import SellerDetails, UserRole, create_user
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, buy, named, shop, write  # noqa: F401
from tests.integration.test_sellers import place

API = "/api/v1"


def slug_of(shop: dict[str, Any]) -> str:
    return str(shop["SA"].seller_profile.slug)


class TestShopPage:
    def test_a_new_shop_shows_no_rates_from_small_numbers(
        self, client: TestClient, shop: dict[str, Any]
    ) -> None:
        r = client.get(f"{API}/shops/{slug_of(shop)}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["name"] == shop["SA"].seller_profile.business_name
        assert body["orders_completed"] == 0
        assert body["cancellation_rate"] is None and body["on_time_rate"] is None
        assert body["rating_average"] is None
        assert "email" not in body and "phone" not in body

    def test_rates_appear_from_ten_orders(
        self, client: TestClient, db_session: Session, shop: dict[str, Any]
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        orders = [buy(db_session, shop, buyer) for _ in range(10)]
        orders.append(buy(db_session, shop, buyer, status=OrderStatus.CANCELLED))
        today = datetime.now(UTC)
        for i, order in enumerate(orders[:10]):
            late = i >= 7  # three of ten delivered after the promised day
            day = order.latest_date + timedelta(days=2 if late else 0)
            db_session.execute(
                update(Order)
                .where(Order.id == order.id)
                .values(completed_at=datetime(day.year, day.month, day.day, 6, tzinfo=UTC))
            )
        db_session.commit()
        body = client.get(f"{API}/shops/{slug_of(shop)}").json()
        assert body["orders_completed"] == 10
        assert body["cancellation_rate"] == {"value": 0.091, "out_of": 11}
        assert body["on_time_rate"] == {"value": 0.7, "out_of": 10}
        assert today  # the window is the last 90 days from now

    def test_a_paid_order_counts_as_cancelled_only_when_the_shop_ended_it(
        self, client: TestClient, db_session: Session, shop: dict[str, Any]
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        for _ in range(9):
            buy(db_session, shop, buyer)
        for actor in (
            escrow.Actor(ActorRole.SELLER, shop["SA"].id),
            escrow.Actor(ActorRole.BUYER, buyer.id),
        ):
            paid = place(db_session, buyer, shop["SA"].id, shop["kettle"])
            escrow.transition(
                db_session,
                paid.id,
                OrderStatus.REFUNDED,
                actor=actor,
                idempotency_key=f"cancel-{paid.id}",
            )

        body = client.get(f"{API}/shops/{slug_of(shop)}").json()

        assert body["cancellation_rate"] == {"value": 0.1, "out_of": 10}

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
    def test_the_figures_come_from_the_settings(self, client: TestClient) -> None:
        body = client.get(f"{API}/site/policies").json()
        assert body["return_window_days"] == 7
        assert body["return_answer_days"] == 3
        assert body["return_collect_days"] == 7
        assert body["payment_timeout_minutes"] == 30
        assert [z["zone"] for z in body["delivery_zones"]] == ["local", "city", "hill", "remote"]
        assert body["delivery_zones"][-1]["cod_allowed"] is False
