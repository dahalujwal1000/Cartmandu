"""A row of new products shows the range of the shop, also after one seller's big delivery."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Product
from tests.factories.catalog import offer, product, seller

API = "/api/v1/products"
TODAY = datetime(2026, 12, 23, 6, tzinfo=UTC)

# Main category, subcategory, products from old to new, and the day they came.
DELIVERIES = [
    ("Home", "Kitchen", ["Kettle", "Pan"], 9),
    ("Books", "Stationery", ["Pen", "Ink"], 5),
    ("Fashion", "Clothing", ["Shirt"], 2),
    ("Fashion", "Footwear", ["Boot 1", "Boot 2", "Boot 3", "Boot 4"], 1),
]


@pytest.fixture
def shop(db_session: Session) -> Session:
    s1 = [offer("S1", 1000, stock=5)]
    records = [
        product(f"P{n}{i}", category=main, subcategory=sub, name=name, offers=s1)
        for n, (main, sub, names, _) in enumerate(DELIVERIES)
        for i, name in enumerate(names)
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")
    for _, _, names, days in DELIVERIES:
        db_session.execute(
            update(Product)
            .where(Product.name_en.in_(names))
            .values(created_at=TODAY - timedelta(days=days))
        )
    db_session.commit()
    return db_session


def names(client: TestClient, **params: str | int) -> list[str]:
    """All pages of a list, one after the other."""
    found: list[str] = []
    cursor: dict[str, str] = {}
    while True:
        r = client.get(API, params={**params, **cursor})
        assert r.status_code == 200, r.text
        found += [item["name_en"] for item in r.json()["items"]]
        if r.json()["next_cursor"] is None:
            return found
        cursor = {"cursor": r.json()["next_cursor"]}


def test_main_categories_take_turns_with_their_newest_product(
    client: TestClient, shop: Session
) -> None:
    in_turn = ["Boot 4", "Ink", "Pan", "Boot 3", "Pen", "Kettle", "Boot 2", "Boot 1", "Shirt"]
    assert names(client, sort="varied") == in_turn
    assert names(client, sort="varied", limit=2) == in_turn  # no page repeats or skips one


def test_inside_a_main_category_its_subcategories_take_turns(
    client: TestClient, shop: Session
) -> None:
    fashion = names(client, sort="varied", category="fashion")
    assert fashion == ["Boot 4", "Shirt", "Boot 3", "Boot 2", "Boot 1"]


def test_newest_stays_by_day_and_mixes_what_came_at_the_same_moment(
    client: TestClient, shop: Session
) -> None:
    assert names(client, sort="newest")[:5] == ["Boot 4", "Boot 3", "Boot 2", "Boot 1", "Shirt"]

    shop.execute(update(Product).values(created_at=TODAY))
    shop.commit()

    first = names(client, sort="newest")[:3]
    assert {name.split()[0] for name in first} == {"Boot", "Ink", "Pan"}
