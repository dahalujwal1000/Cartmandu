# ruff: noqa: F811 (fixtures shared from test_reviews and test_review_fraud)
"""Ratings on product cards, the rating and brand filters and the "top rated" sort (M3)."""

import dataclasses
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.reviews import fraud
from app.modules.reviews import service as reviews_service
from app.modules.users.models import User
from tests.factories.catalog import offer, product, seller
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers
from tests.integration.test_review_fraud import Detector, detector, verdict  # noqa: F401
from tests.integration.test_reviews import as_user, buy, named, shop, write  # noqa: F401

API = "/api/v1"


def card(c: TestClient, slug: str, **params: Any) -> dict[str, Any]:
    items = c.get(f"{API}/products", params=params).json()["items"]
    return next(i for i in items if i["slug"] == slug)


def reviewer(
    session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient], name: str
) -> TestClient:
    buyer = named(session, name)
    buy(session, shop, buyer)
    return as_user(buyer)


class TestRatingOnCards:
    def test_published_reviews_give_the_average_and_count(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        assert card(as_user(named(db_session, "Nobody")), "product-k1")["rating_average"] is None
        a = reviewer(db_session, shop, as_user, "Maya Gurung")
        b = reviewer(db_session, shop, as_user, "Hari Thapa")
        assert write(a, {"rating": 5, "body": "Boils a litre in four minutes."}).status_code == 201
        assert write(b, {"rating": 4, "body": "Good, the handle gets warm."}).status_code == 201
        k1 = card(a, "product-k1")
        assert (k1["rating_average"], k1["rating_count"]) == (4.5, 2)

    def test_the_product_page_carries_the_same_rating_as_the_card(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        a = reviewer(db_session, shop, as_user, "Maya Gurung")
        b = reviewer(db_session, shop, as_user, "Hari Thapa")
        before = a.get(f"{API}/products/product-k1").json()
        assert (before["rating_average"], before["rating_count"]) == (None, 0)
        write(a, {"rating": 5, "body": "Boils a litre in four minutes."})
        write(b, {"rating": 4, "body": "Good, the handle gets warm."})
        page = a.get(f"{API}/products/product-k1").json()
        assert (page["rating_average"], page["rating_count"]) == (4.5, 2)

    def test_an_edit_or_a_deletion_changes_the_rating(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        a = reviewer(db_session, shop, as_user, "Maya Gurung")
        b = reviewer(db_session, shop, as_user, "Hari Thapa")
        write(a, {"rating": 5, "body": "Boils a litre in four minutes."})
        mine = write(b, {"rating": 4, "body": "Good, the handle gets warm."}).json()
        b.patch(f"{API}/reviews/{mine['id']}", json={"rating": 1}, headers=csrf_headers(b))
        assert card(a, "product-k1")["rating_average"] == 3.0
        b.delete(f"{API}/reviews/{mine['id']}", headers=csrf_headers(b))
        k1 = card(a, "product-k1")
        assert (k1["rating_average"], k1["rating_count"]) == (5.0, 1)

    def test_held_reviews_do_not_count_until_published(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        detector: Detector,
    ) -> None:
        a = reviewer(db_session, shop, as_user, "Maya Gurung")
        b = reviewer(db_session, shop, as_user, "Hari Thapa")
        write(a, {"rating": 4, "body": "Boils a litre in four minutes."})
        detector.answer = verdict(True, "burst")
        fraud.check_pending(db_session, now=datetime.now(UTC))
        assert card(a, "product-k1")["rating_count"] == 0

        detector.answer = verdict(False)
        write(b, {"rating": 2, "body": "The lid broke within a week."})
        fraud.check_pending(db_session, now=datetime.now(UTC))
        assert card(a, "product-k1")["rating_average"] == 2.0

        held = reviews_service.held_reviews(db_session, limit=5, offset=0)[0][0]
        reviews_service.moderate(db_session, held.id, "publish", now=datetime.now(UTC))
        db_session.commit()
        k1 = card(a, "product-k1")
        assert (k1["rating_average"], k1["rating_count"]) == (3.0, 2)


class TestFilters:
    def rate(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        ratings: dict[str, int],
    ) -> TestClient:
        c: TestClient | None = None
        for i, (item, stars) in enumerate(ratings.items()):
            buyer = named(db_session, f"Buyer {i}")
            buy(db_session, shop, buyer, item=item)
            c = as_user(buyer)
            slug = "product-k1" if item == "kettle" else "product-s1"
            body = {"rating": stars, "body": "Honest words about this product."}
            assert write(c, body, slug=slug).status_code == 201
        assert c is not None
        return c

    def test_min_rating_and_top_rated_sort(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        c = self.rate(db_session, shop, as_user, {"kettle": 3, "socks": 5})
        slugs = [
            i["slug"] for i in c.get(f"{API}/products", params={"sort": "rating"}).json()["items"]
        ]
        assert slugs == ["product-s1", "product-k1"]
        four_up = c.get(f"{API}/products", params={"min_rating": 4}).json()["items"]
        assert [i["slug"] for i in four_up] == ["product-s1"]
        assert c.get(f"{API}/products", params={"min_rating": 6}).status_code == 422

    def test_filters_combine_with_search(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        c = self.rate(db_session, shop, as_user, {"kettle": 5, "socks": 5})
        found = c.get(f"{API}/products", params={"q": "kettle", "min_rating": 4}).json()["items"]
        assert [i["slug"] for i in found] == ["product-k1"]


class TestBrands:
    def shop_with_brands(self, db_session: Session) -> None:
        s = seller("BR")

        def branded(ref: str, brand: str) -> Any:
            return dataclasses.replace(
                product(ref, name=f"Shoe {ref}", offers=[offer("BR", 100_000)]), brand=brand
            )

        import_catalogue(
            db_session,
            [s],
            [branded("B1", "Goldstar"), branded("B2", "Goldstar"), branded("B3", "Caliber")],
            demo_password=DEFAULT_PASSWORD,
        )

    def test_brands_are_counted_and_filtered(self, db_session: Session, client: TestClient) -> None:
        self.shop_with_brands(db_session)
        page = client.get(f"{API}/products").json()
        assert page["brands"][:2] == [
            {"brand": "Goldstar", "count": 2},
            {"brand": "Caliber", "count": 1},
        ]
        only = client.get(f"{API}/products", params={"brand": "goldstar"}).json()
        assert {i["brand"] for i in only["items"]} == {"Goldstar"}
        # The brand list ignores the brand filter, so more brands can still be picked.
        assert {b["brand"] for b in only["brands"]} >= {"Goldstar", "Caliber"}
        both = client.get(f"{API}/products", params=[("brand", "Goldstar"), ("brand", "Caliber")])
        assert len(both.json()["items"]) == 3

    def test_later_pages_skip_the_brand_list(self, db_session: Session, client: TestClient) -> None:
        self.shop_with_brands(db_session)
        first = client.get(f"{API}/products", params={"limit": 1}).json()
        later = client.get(f"{API}/products", params={"cursor": first["next_cursor"]}).json()
        assert first["brands"] and later["brands"] == []
