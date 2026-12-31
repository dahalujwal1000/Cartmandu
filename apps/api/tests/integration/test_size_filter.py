"""Products in my size (R64): only what a seller has in stock in it, and which sizes there are."""

from dataclasses import replace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.search.models import SearchMiss
from tests.factories.catalog import offer, product, seller

API = "/api/v1/products"
S1 = offer("S1", 1000, stock=60)


def stock_of(session: Session, ref: str, size: str) -> list[Offer]:
    return list(
        session.scalars(
            select(Offer)
            .join(ProductVariant, ProductVariant.id == Offer.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(Product.external_ref == ref, ProductVariant.attributes["size"].astext == size)
        )
    )


@pytest.fixture
def shop(db_session: Session) -> Session:
    """Two shoes, a shirt, jeans, a kettle, and water in bottles."""
    s1 = [offer("S1", 1000, stock=60)]
    records = [
        replace(
            product("RUN", name="Runner", offers=s1),
            sizes=("EU 9.5", "EU 41", "EU 42"),
            brand="Goldstar",
        ),
        replace(
            product("BOOT", name="Boot", offers=[*s1, offer("S2", 900, stock=30)]),
            sizes=("EU 42", "EU 43"),
            brand="Caliber",
        ),
        replace(
            product("SHIRT", subcategory="Clothing", name="Shirt", offers=s1),
            sizes=("S", "M", "XL"),
        ),
        replace(
            product("JEANS", subcategory="Clothing", name="Jeans", offers=s1),
            sizes=("30", "32"),
        ),
        replace(
            product("WATER", category="Groceries", subcategory="Drinks", name="Water", offers=s1),
            sizes=("500 ml", "1 l"),
        ),
        product("KETTLE", category="Home", subcategory="Kitchen", name="Kettle", offers=s1),
    ]
    import_catalogue(
        db_session, [seller("S1"), seller("S2")], records, demo_password="test-password-123"
    )
    db_session.execute(update(Offer).values(stock=5))  # the import leaves some sizes sold out
    db_session.commit()
    return db_session


def search(client: TestClient, **params: Any) -> dict[str, Any]:
    r = client.get(API, params=params)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    return body


def names(page: dict[str, Any]) -> set[str]:
    return {item["name_en"] for item in page["items"]}


def test_finds_the_products_in_that_size(client: TestClient, shop: Session) -> None:
    assert names(search(client, size="EU 42")) == {"Runner", "Boot"}
    assert names(search(client, size="EU 43")) == {"Boot"}
    assert names(search(client, size="EU 99")) == set()


def test_finds_any_of_several_sizes(client: TestClient, shop: Session) -> None:
    assert names(search(client, size=["EU 43", "M"])) == {"Boot", "Shirt"}


def test_a_size_that_is_sold_out_or_hidden_is_not_found(client: TestClient, shop: Session) -> None:
    [runner] = stock_of(shop, "RUN", "EU 42")
    runner.stock = 0
    for boot in stock_of(shop, "BOOT", "EU 42"):
        boot.is_active = False
    shop.commit()

    page = search(client, size="EU 42")

    assert names(page) == set()
    assert {"kind": "shoes", "sizes": ["EU 9.5", "EU 41", "EU 43"]} in page["sizes"]


def test_a_shop_page_finds_the_sizes_of_that_shop(client: TestClient, shop: Session) -> None:
    [first, second] = stock_of(shop, "BOOT", "EU 43")
    slugs = {
        o["seller_id"]: o["seller_slug"]
        for v in client.get(f"{API}/product-boot").json()["variants"]
        for o in v["offers"]
    }
    first.stock = 0
    shop.commit()

    assert names(search(client, size="EU 43", seller=slugs[str(first.seller_id)])) == set()
    assert names(search(client, size="EU 43", seller=slugs[str(second.seller_id)])) == {"Boot"}


def test_lists_the_sizes_by_kind_from_small_to_large(client: TestClient, shop: Session) -> None:
    assert search(client)["sizes"] == [
        {"kind": "shoes", "sizes": ["EU 9.5", "EU 41", "EU 42", "EU 43"]},
        {"kind": "clothes", "sizes": ["S", "M", "XL"]},
        {"kind": "waist", "sizes": ["30", "32"]},
    ]


def test_children_are_found_by_their_age(client: TestClient, shop: Session) -> None:
    frock = replace(
        product("FROCK", category="Kids' Fashion", subcategory="Girls' Clothes", offers=[S1]),
        sizes=("2-3 years", "4-5 years"),
    )
    import_catalogue(shop, [seller("S1")], [frock], demo_password="test-password-123")
    [small] = stock_of(shop, "FROCK", "2-3 years")
    [large] = stock_of(shop, "FROCK", "4-5 years")
    small.stock, large.stock = 0, 5
    shop.commit()

    assert search(client)["ages"] == ["4-5 years"]
    assert "4-5 years" not in str(search(client)["sizes"])
    assert len(search(client, size="4-5 years")["items"]) == 1
    assert search(client, size="2-3 years")["items"] == []


def test_the_sizes_are_those_of_the_results(client: TestClient, shop: Session) -> None:
    only_boots = search(client, brand="Caliber")
    kettles = search(client, category="home")

    assert only_boots["sizes"] == [{"kind": "shoes", "sizes": ["EU 42", "EU 43"]}]
    assert kettles["sizes"] == []


def test_a_chosen_size_leaves_the_others_to_choose(client: TestClient, shop: Session) -> None:
    page = search(client, size="EU 41", category="mens-fashion-footwear")

    assert page["sizes"] == [{"kind": "shoes", "sizes": ["EU 9.5", "EU 41", "EU 42", "EU 43"]}]
    assert page["brands"] == [{"brand": "Goldstar", "count": 1}]


def test_only_the_first_page_lists_the_sizes(client: TestClient, shop: Session) -> None:
    first = search(client, limit=2)
    second = search(client, limit=2, cursor=first["next_cursor"])

    assert first["sizes"] and second["sizes"] == []


def test_a_search_in_one_size_is_not_a_missing_product(client: TestClient, shop: Session) -> None:
    search(client, q="runner", size="EU 43")

    assert shop.scalar(select(func.count()).select_from(SearchMiss)) == 0


def test_the_card_speaks_of_the_size_that_was_asked_for(client: TestClient, shop: Session) -> None:
    """The cheap shop is out of EU 42: the price is the other one's, and only that one sells it."""
    cheap = next(o for o in stock_of(shop, "BOOT", "EU 42") if o.price_paisa == 900)
    cheap.stock = 0
    shop.commit()

    [any_size] = [i for i in search(client)["items"] if i["name_en"] == "Boot"]
    [in_42] = [i for i in search(client, size="EU 42")["items"] if i["name_en"] == "Boot"]

    assert (any_size["best_price_paisa"], any_size["offer_count"]) == (900, 2)
    assert (in_42["best_price_paisa"], in_42["offer_count"]) == (1000, 1)
    assert "Boot" not in names(search(client, size="EU 42", max_price=950))
