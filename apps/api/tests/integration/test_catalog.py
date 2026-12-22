"""Catalogue endpoints and the catalogue import, against a real PostgreSQL."""

from dataclasses import replace
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, PriceHistory, Product
from tests.factories.catalog import offer, product, seller

API = "/api/v1"


@pytest.fixture
def catalogue(db_session: Session) -> None:
    """Five products in two categories, with two sellers."""
    sellers = [seller("S1"), seller("S2", verified=False)]
    products = [
        # Cheaper item price but a delivery fee: landed 1300 vs 1250 from S2.
        product(
            "T1",
            name="Alpha Shoes",
            offers=[offer("S1", 1000, fee=300), offer("S2", 1150, fee=100)],
        ),
        product("T2", name="Bravo Sandals", offers=[offer("S1", 2000)]),
        product("T3", name="Charlie Boots", offers=[offer("S2", 3000, stock=0)]),
        product(
            "T4",
            name="Delta Kettle",
            category="TV & Home Appliances",
            subcategory="Kitchen",
            offers=[offer("S1", 4000, history=[(40, 5000), (10, 4500), (1, 4000)])],
        ),
        product(
            "T5",
            name="Echo Fan",
            category="TV & Home Appliances",
            subcategory="Cooling",
            offers=[offer("S1", 500, history=[(20, 400), (2, 500)])],
        ),
    ]
    import_catalogue(db_session, sellers, products, demo_password="test-password-123")


def names(client: TestClient, query: str = "") -> list[str]:
    response = client.get(f"{API}/products?{query}")
    assert response.status_code == 200, response.text
    return [item["name_en"] for item in response.json()["items"]]


@pytest.mark.usefixtures("catalogue")
class TestBrowsing:
    def test_category_tree_nests_subcategories(self, client: TestClient) -> None:
        tree = {c["slug"]: c for c in client.get(f"{API}/categories").json()}

        assert set(tree) == {"mens-fashion", "tv-home-appliances"}
        assert [c["slug"] for c in tree["tv-home-appliances"]["children"]] == [
            "tv-home-appliances-kitchen",
            "tv-home-appliances-cooling",
        ]

    def test_top_level_category_includes_its_subcategories(self, client: TestClient) -> None:
        assert sorted(names(client, "category=tv-home-appliances")) == [
            "Delta Kettle",
            "Echo Fan",
        ]
        assert names(client, "category=tv-home-appliances-cooling") == ["Echo Fan"]

    def test_unknown_category_is_404(self, client: TestClient) -> None:
        response = client.get(f"{API}/products?category=nope")

        assert response.status_code == 404
        assert response.json()["code"] == "category_not_found"

    def test_sort_by_landed_price(self, client: TestClient) -> None:
        assert names(client, "sort=price_asc") == [
            "Echo Fan",
            "Alpha Shoes",
            "Bravo Sandals",
            "Charlie Boots",
            "Delta Kettle",
        ]
        assert names(client, "sort=price_desc")[0] == "Delta Kettle"

    def test_price_filter_uses_landed_price(self, client: TestClient) -> None:
        # Alpha's cheapest landed price is 1250 (S2), so it is in range 1200-2000.
        assert names(client, "min_price=1200&max_price=2000&sort=price_asc") == [
            "Alpha Shoes",
            "Bravo Sandals",
        ]

    def test_summary_fields(self, client: TestClient) -> None:
        items = {i["name_en"]: i for i in client.get(f"{API}/products").json()["items"]}

        assert items["Alpha Shoes"]["best_price_paisa"] == 1250
        assert items["Alpha Shoes"]["offer_count"] == 2
        assert items["Alpha Shoes"]["category"]["slug"] == "mens-fashion-footwear"
        assert items["Charlie Boots"]["in_stock"] is False

    def test_a_cheaper_seller_without_stock_does_not_set_the_price(
        self, client: TestClient, db_session: Session
    ) -> None:
        cheap_but_gone = offer("S1", 700, stock=0)
        import_catalogue(
            db_session,
            [seller("S1"), seller("S2")],
            [product("T6", name="Foxtrot Cap", offers=[cheap_but_gone, offer("S2", 900)])],
            demo_password="test-password-123",
        )

        [card] = client.get(f"{API}/products?q=foxtrot").json()["items"]
        page = client.get(f"{API}/products/{card['slug']}").json()

        assert (card["best_price_paisa"], page["best_price_paisa"]) == (900, 900)

    def test_a_sold_out_product_keeps_its_last_price(self, client: TestClient) -> None:
        items = {i["name_en"]: i for i in client.get(f"{API}/products").json()["items"]}

        assert items["Charlie Boots"]["best_price_paisa"] == 3000

    def test_pages_cover_every_product_once(self, client: TestClient) -> None:
        seen: list[str] = []
        url = f"{API}/products?sort=name&limit=2"
        while url:
            body = client.get(url).json()
            seen += [i["name_en"] for i in body["items"]]
            url = (
                f"{API}/products?sort=name&limit=2&cursor={body['next_cursor']}"
                if (body["next_cursor"])
                else ""
            )

        assert seen == sorted(seen)
        assert len(seen) == len(set(seen)) == 5

    def test_invalid_cursor_is_400(self, client: TestClient) -> None:
        response = client.get(f"{API}/products?cursor=garbage")

        assert response.status_code == 400
        assert response.json()["code"] == "invalid_cursor"

    def test_page_size_is_capped(self, client: TestClient) -> None:
        assert client.get(f"{API}/products?limit=500").status_code == 422


@pytest.mark.usefixtures("catalogue")
class TestProductPage:
    def test_offers_sorted_by_landed_price_with_seller_details(self, client: TestClient) -> None:
        body = client.get(f"{API}/products/product-t1").json()
        offers = body["variants"][0]["offers"]

        assert [o["landed_price_paisa"] for o in offers] == [1250, 1300]
        assert [o["seller_name"] for o in offers] == ["Test Pasal S2", "Test Pasal S1"]
        assert [o["seller_verified"] for o in offers] == [False, True]
        assert body["best_price_paisa"] == 1250
        assert body["parent_category"]["slug"] == "mens-fashion"

    def test_price_drop_earns_the_badge(self, client: TestClient) -> None:
        body = client.get(f"{API}/products/product-t4").json()

        assert len(body["price_history"]) == 30
        assert body["price_history"][0]["price_paisa"] == 5000
        assert body["price_history"][-1]["price_paisa"] == 4000
        assert body["lowest_in_30_days"] is True

    def test_price_rise_and_flat_price_do_not(self, client: TestClient) -> None:
        assert client.get(f"{API}/products/product-t5").json()["lowest_in_30_days"] is False
        assert client.get(f"{API}/products/product-t2").json()["lowest_in_30_days"] is False

    def test_a_sold_out_seller_sets_neither_todays_price_nor_the_badge(
        self, client: TestClient, db_session: Session
    ) -> None:
        cheaper = [(40, 3000), (5, 2500)]
        offers = [
            offer("S3", 2500, stock=0, history=cheaper),
            offer("S4", 2700, history=[(40, 3000), (5, 2700)]),
        ]
        item = product("T6", name="Foxtrot Teddy", offers=offers)
        import_catalogue(
            db_session, [seller("S3"), seller("S4")], [item], demo_password="test-password-123"
        )

        body = client.get(f"{API}/products/product-t6").json()

        prices = [p["price_paisa"] for p in body["price_history"]]
        assert prices[-1] == body["best_price_paisa"] == 2700  # what a shopper can buy it for
        assert prices[-2] == 2500  # past days stay as recorded: who had stock then is unknown
        assert body["lowest_in_30_days"] is False

    def test_without_any_stock_the_chart_keeps_the_last_price(self, client: TestClient) -> None:
        body = client.get(f"{API}/products/product-t3").json()

        assert body["price_history"][-1]["price_paisa"] == 3000

    def test_inactive_offers_are_hidden(self, client: TestClient, db_session: Session) -> None:
        cheapest = db_session.scalar(select(Offer).where(Offer.price_paisa == 1150))
        assert cheapest is not None
        cheapest.is_active = False
        db_session.commit()

        body = client.get(f"{API}/products/product-t1").json()

        assert [o["landed_price_paisa"] for o in body["variants"][0]["offers"]] == [1300]
        assert names(client, "min_price=1300&max_price=1300") == ["Alpha Shoes"]

    def test_deleted_product_is_404(self, client: TestClient, db_session: Session) -> None:
        item = db_session.scalar(select(Product).where(Product.slug == "product-t2"))
        assert item is not None
        item.deleted_at = datetime.now(UTC)
        db_session.commit()

        response = client.get(f"{API}/products/product-t2")

        assert response.status_code == 404
        assert response.json()["code"] == "product_not_found"
        assert "Bravo Sandals" not in names(client)


def test_import_stores_and_updates_product_details(db_session: Session, client: TestClient) -> None:
    sellers = [seller("S8")]
    photo = {
        "url": "/catalogue/abo/abc.webp",
        "thumb": "/catalogue/abo/abc-480.webp",
        "alt": "Running shoes",
        "credit_name": "Amazon.com",
        "credit_url": "https://example.org/abo",
        "source": "abo",
    }
    detailed = replace(
        product("D1", offers=[offer("S8", 1500)]),
        description="Breathable mesh upper\nCushioned sole",
        colour="Navy",
        material="Mesh",
        images=[photo],
    )
    plain = product("D2", offers=[offer("S8", 900)])
    import_catalogue(db_session, sellers, [detailed, plain], demo_password="test-password-123")

    body = client.get(f"{API}/products/product-d1").json()
    bare = client.get(f"{API}/products/product-d2").json()

    assert body["description"] == "Breathable mesh upper\nCushioned sole"
    assert (body["colour"], body["material"]) == ("Navy", "Mesh")
    assert body["images"][0]["source"] == "abo"
    assert (bare["description"], bare["colour"], bare["material"]) == (None, None, None)

    # A later import replaces the details rather than keeping stale ones.
    changed = replace(detailed, description=None, colour="Black", material=None)
    import_catalogue(db_session, sellers, [changed, plain], demo_password="test-password-123")
    again = client.get(f"{API}/products/product-d1").json()

    assert (again["description"], again["colour"], again["material"]) == (None, "Black", None)


def test_import_is_safe_to_rerun(db_session: Session) -> None:
    sellers = [seller("S9")]
    products = [product("R1", offers=[offer("S9", 1000, history=[(10, 1200), (1, 1000)])])]

    first = import_catalogue(db_session, sellers, products, demo_password="test-password-123")
    second = import_catalogue(db_session, sellers, products, demo_password="test-password-123")

    assert (first.products_created, first.offers_created, first.price_rows_created) == (1, 1, 2)
    assert (second.products_created, second.products_updated, second.sellers_created) == (0, 1, 0)
    assert second.price_rows_created == 0
    assert db_session.scalar(select(func.count()).select_from(PriceHistory)) == 2
