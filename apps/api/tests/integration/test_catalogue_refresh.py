"""A deploy brings new photos and texts to a running shop, and touches nothing a seller set."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import ProductRecord, import_catalogue, refresh_details
from app.modules.catalog.models import Offer
from tests.factories.catalog import offer, product, seller

API = "/api/v1"
PHOTO = {"url": "/catalogue/new.webp", "thumb": "/catalogue/new-480.webp", "alt": "New photo"}


@pytest.fixture
def running_shop(db_session: Session) -> list[ProductRecord]:
    """Two imported products; their seller has since changed the first one's price and stock."""
    records = [
        product("W1", offers=[offer("S1", 1000, stock=20)]),
        product("W2", offers=[offer("S1", 2000)]),
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")
    changed = db_session.scalars(select(Offer).where(Offer.price_paisa == 1000)).one()
    changed.price_paisa, changed.stock = 1450, 3
    db_session.commit()
    return records


def test_refresh_changes_photos_and_texts_only(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    first, second = running_shop
    better = replace(
        first, images=[PHOTO], description="Own words", colour="Red", name_en="Other name"
    )

    updated = refresh_details(db_session, [better, second])

    body = client.get(f"{API}/products/product-w1").json()
    assert updated == 1
    assert body["images"][0]["url"] == "/catalogue/new.webp"
    assert (body["description"], body["colour"]) == ("Own words", "Red")
    assert body["name_en"] == "Test Product W1"
    offers = db_session.scalars(select(Offer).order_by(Offer.price_paisa)).all()
    assert [(o.price_paisa, o.stock) for o in offers] == [(1450, 3), (2000, 5)]


def test_refresh_brings_the_nepali_names_and_search_words(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    first, second = running_shop
    named = replace(first, name_ne="गोल्डस्टार खेल जुत्ता", name_romanized="juta जुत्ता")

    assert refresh_details(db_session, [named, second]) == 1

    assert client.get(f"{API}/products/product-w1").json()["name_ne"] == "गोल्डस्टार खेल जुत्ता"
    found = client.get(f"{API}/products", params={"q": "गोल्डस्टार"}).json()["items"]
    assert [i["slug"] for i in found] == ["product-w1"]


def test_refresh_does_nothing_without_news(
    db_session: Session, running_shop: list[ProductRecord]
) -> None:
    assert refresh_details(db_session, running_shop) == 0


def test_refresh_never_adds_products(client: TestClient, db_session: Session) -> None:
    updated = refresh_details(db_session, [product("W9", offers=[offer("S1", 1000)])])

    assert updated == 0
    assert client.get(f"{API}/products/product-w9").status_code == 404
