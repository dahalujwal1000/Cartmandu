"""Which categories have something among the results, so that the filters list no dead ends."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from tests.factories.catalog import offer, product, seller

API = "/api/v1/products"


@pytest.fixture
def shop(db_session: Session) -> Session:
    """A red boot, a red kettle and a blue kettle."""
    records = [
        product("BOOT", name="Red Boot", offers=[offer("S1", 1000)]),
        product(
            "RED",
            category="Home",
            subcategory="Kitchen",
            name="Red Kettle",
            offers=[],
            kind="kettle",
        ),
        product(
            "BLUE",
            category="Home",
            subcategory="Kitchen",
            name="Blue Kettle",
            kind="kettle",
            offers=[offer("S1", 2000)],
        ),
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")
    db_session.commit()
    return db_session


def categories(client: TestClient, **params: Any) -> set[str]:
    r = client.get(API, params=params)
    assert r.status_code == 200, r.text
    return set(r.json()["categories"])


def test_lists_the_categories_of_the_results_with_their_parents(
    client: TestClient, shop: Session
) -> None:
    assert categories(client, q="boot") == {"mens-fashion", "mens-fashion-footwear"}
    assert categories(client, q="kettle") == {"home", "home-kitchen"}


def test_the_chosen_category_leaves_the_others_to_choose(client: TestClient, shop: Session) -> None:
    everywhere = {"mens-fashion", "mens-fashion-footwear", "home", "home-kitchen"}

    assert categories(client, q="red", category="home") == everywhere


def test_the_other_filters_count(client: TestClient, shop: Session) -> None:
    assert categories(client, min_price=1_500) == {"home", "home-kitchen"}


def test_nothing_found_has_no_categories(client: TestClient, shop: Session) -> None:
    assert categories(client, q="zzzzqqq") == set()


def test_only_the_first_page_lists_the_categories(client: TestClient, shop: Session) -> None:
    first = client.get(API, params={"limit": 1}).json()
    second = client.get(API, params={"limit": 1, "cursor": first["next_cursor"]}).json()

    assert first["categories"] and second["categories"] == []
