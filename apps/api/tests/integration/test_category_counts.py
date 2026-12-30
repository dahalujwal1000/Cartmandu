"""How many products each category has: what its own list shows."""

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Category, Product
from tests.factories.catalog import offer, product, seller

API = "/api/v1"


@pytest.fixture
def shop(db_session: Session) -> Session:
    """Home > Kitchen has two products, one of them without a seller; Home > Bedding and Men's
    Fashion > Footwear have one each."""
    records = [
        product("BOOT", name="Red Boot", offers=[offer("S1", 1000)]),
        product("PAN", category="Home", subcategory="Kitchen", kind="pan", offers=[]),
        product(
            "POT", category="Home", subcategory="Kitchen", kind="pot", offers=[offer("S1", 2000)]
        ),
        product(
            "QUILT", category="Home", subcategory="Bedding", kind="quilt", offers=[offer("S1", 9)]
        ),
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")
    db_session.commit()
    return db_session


def counts(client: TestClient) -> dict[str, int]:
    r = client.get(f"{API}/categories")
    assert r.status_code == 200, r.text
    tree: list[dict[str, Any]] = r.json()
    return {c["slug"]: c["product_count"] for top in tree for c in [top, *top["children"]]}


def listed(client: TestClient, slug: str) -> int:
    r = client.get(f"{API}/products", params={"category": slug, "limit": 50})
    assert r.status_code == 200, r.text
    return len(r.json()["items"])


def test_a_main_category_counts_its_subcategories(client: TestClient, shop: Session) -> None:
    assert counts(client) == {
        "mens-fashion": 1,
        "mens-fashion-footwear": 1,
        "home": 3,
        "home-kitchen": 2,
        "home-bedding": 1,
    }


def test_every_count_is_the_length_of_that_list(client: TestClient, shop: Session) -> None:
    shown = counts(client)

    assert shown == {slug: listed(client, slug) for slug in shown}


def test_a_withdrawn_product_is_not_counted(client: TestClient, shop: Session) -> None:
    pot = shop.scalars(select(Product).where(Product.external_ref == "POT")).one()
    pot.deleted_at = datetime.now(UTC)
    shop.commit()

    shown = counts(client)

    assert (shown["home"], shown["home-kitchen"]) == (2, 1)


def test_a_hidden_subcategory_leaves_and_its_parent_still_counts_what_it_lists(
    client: TestClient, shop: Session
) -> None:
    """Hiding a subcategory takes it out of the menus; its products stay in the parent's list."""
    shop.execute(update(Category).where(Category.slug == "home-kitchen").values(is_hidden=True))
    shop.commit()

    shown = counts(client)

    assert "home-kitchen" not in shown
    assert shown["home"] == listed(client, "home") == 3


def test_a_category_without_products_counts_none(client: TestClient, shop: Session) -> None:
    shop.add(Category(slug="toys", name_en="Toys", sort_order=99))
    shop.commit()

    assert counts(client)["toys"] == 0


def test_the_page_of_one_category_says_the_same(client: TestClient, shop: Session) -> None:
    page = client.get(f"{API}/categories/home").json()["category"]
    part = client.get(f"{API}/categories/home-kitchen").json()["category"]

    assert page["product_count"] == 3
    assert {c["slug"]: c["product_count"] for c in page["children"]} == {
        "home-kitchen": 2,
        "home-bedding": 1,
    }
    assert part["product_count"] == 2
