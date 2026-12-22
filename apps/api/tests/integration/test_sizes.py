"""Sizes (ADR 0040): each one has its own stock, and a running shop gets them without a mix-up."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import ProductRecord, import_catalogue, refresh_details
from app.modules.catalog.models import Offer, ProductVariant, SaleEvent, SaleOffer
from app.modules.users.models import UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import make_user

API = "/api/v1"
SIZES = ("EU 40", "EU 41", "EU 42")
HISTORY = [(40, 1200), (20, 1100), (2, 1000)]


def shoe(sizes: tuple[str, ...] = SIZES) -> ProductRecord:
    offers = [offer("S1", 1000, stock=30, history=HISTORY), offer("S2", 1300, fee=50, stock=9)]
    return replace(product("SHOE", offers=offers), sizes=sizes)


@pytest.fixture
def shop(db_session: Session) -> None:
    """A shop that sells the shoe in three sizes."""
    import_catalogue(
        db_session, [seller("S1"), seller("S2")], [shoe()], demo_password="test-password-123"
    )


@pytest.fixture
def old_shop(db_session: Session) -> None:
    """A running shop from before there were sizes; the first seller has sold some since."""
    import_catalogue(
        db_session,
        [seller("S1"), seller("S2")],
        [shoe(sizes=())],
        demo_password="test-password-123",
    )
    first = db_session.scalars(select(Offer).where(Offer.price_paisa == 1000)).one()
    first.stock = 12
    db_session.commit()


def page(client: TestClient) -> dict[str, Any]:
    body: dict[str, Any] = client.get(f"{API}/products/product-shoe").json()
    return body


def stock_by_seller(body: dict[str, Any]) -> dict[int, int]:
    """Total stock over all sizes, by the seller's price."""
    totals: dict[int, int] = {}
    for variant in body["variants"]:
        for o in variant["offers"]:
            totals[o["price_paisa"]] = totals.get(o["price_paisa"], 0) + o["stock"]
    return totals


def test_a_product_is_sold_in_sizes_in_their_order(client: TestClient, shop: None) -> None:
    body = page(client)

    assert [v["attributes"] for v in body["variants"]] == [{"size": s} for s in SIZES]
    assert [v["sku"] for v in body["variants"]] == [
        "SKU-SHOE-EU40",
        "SKU-SHOE-EU41",
        "SKU-SHOE-EU42",
    ]
    assert stock_by_seller(body) == {1000: 30, 1300: 9}
    assert all(len(v["offers"]) == 2 for v in body["variants"])


def test_a_card_counts_sellers_and_not_their_sizes(client: TestClient, shop: None) -> None:
    [card] = client.get(f"{API}/products").json()["items"]

    assert card["offer_count"] == 2
    assert card["best_price_paisa"] == 1000


def test_sizes_do_not_change_the_price_history(
    client: TestClient, db_session: Session, shop: None
) -> None:
    with_sizes = page(client)["price_history"]
    plain = replace(product("PLAIN", offers=shoe().offers), slug="plain")
    import_catalogue(
        db_session, [seller("S1"), seller("S2")], [plain], demo_password="test-password-123"
    )

    assert client.get(f"{API}/products/plain").json()["price_history"] == with_sizes


def test_two_sizes_are_two_lines_in_the_cart(client: TestClient, shop: None) -> None:
    variants = page(client)["variants"]
    in_stock = [o["id"] for v in variants for o in v["offers"][:1] if o["stock"]][:2]

    for offer_id in in_stock:
        added = client.post(f"{API}/cart/items", json={"offer_id": offer_id, "quantity": 1})
        assert added.status_code in (200, 201), added.text

    [group] = client.get(f"{API}/cart").json()["groups"]
    sizes = {item["variant_attributes"]["size"] for item in group["items"]}
    assert len(group["items"]) == len(sizes) == 2


def test_importing_twice_adds_nothing(client: TestClient, db_session: Session, shop: None) -> None:
    before = page(client)

    import_catalogue(db_session, [], [replace(shoe(), offers=[])], demo_password="unused-password")

    assert page(client) == before


def test_a_running_shop_gets_the_sizes_and_keeps_prices_and_stock(
    client: TestClient, db_session: Session, old_shop: None
) -> None:
    before = page(client)

    assert refresh_details(db_session, [shoe()]) == 1

    after = page(client)
    assert [v["attributes"] for v in after["variants"]] == [{"size": s} for s in SIZES]
    assert stock_by_seller(after) == {1000: 12, 1300: 9}
    assert after["price_history"] == before["price_history"]
    assert after["best_price_paisa"] == before["best_price_paisa"]


def test_the_second_deploy_changes_nothing(
    client: TestClient, db_session: Session, old_shop: None
) -> None:
    refresh_details(db_session, [shoe()])
    after = page(client)

    assert refresh_details(db_session, [shoe()]) == 0
    assert page(client) == after


def test_a_listing_nobody_ordered_makes_way_for_its_sizes(
    db_session: Session, old_shop: None
) -> None:
    refresh_details(db_session, [shoe()])

    skus = db_session.scalars(select(ProductVariant.sku).order_by(ProductVariant.sku)).all()
    assert skus == ["SKU-SHOE-EU40", "SKU-SHOE-EU41", "SKU-SHOE-EU42"]


def test_a_cart_from_before_does_not_get_a_size_nobody_chose(
    client: TestClient, db_session: Session, old_shop: None
) -> None:
    [variant] = page(client)["variants"]
    old_offer = variant["offers"][0]["id"]
    client.post(f"{API}/cart/items", json={"offer_id": old_offer, "quantity": 1})

    refresh_details(db_session, [shoe()])

    [group] = client.get(f"{API}/cart").json()["groups"]
    [line] = group["items"]
    assert (line["variant_attributes"], line["issue"]) == ({}, "unavailable")
    # The product page offers the sizes only.
    body = page(client)
    assert [v["attributes"] for v in body["variants"]] == [{"size": s} for s in SIZES]
    assert stock_by_seller(body) == {1000: 12, 1300: 9}


def put_on_sale(session: Session, price: int, **units_by_size: int) -> str:
    """A running sale with some sizes of the first seller's shoe. Returns its address."""
    now = datetime.now(UTC)
    event = SaleEvent(
        slug="dashain-sale",
        name_en="Dashain Sale",
        starts_at=now - timedelta(hours=1),
        ends_at=now + timedelta(hours=5),
        created_by=make_user(session, UserRole.ADMIN).id,
    )
    session.add(event)
    session.flush()
    for listing in session.scalars(select(Offer).where(Offer.price_paisa == 1000)):
        units = units_by_size.get(listing.variant.attributes["size"].replace(" ", ""))
        if units:
            listing.stock = 50
            session.add(
                SaleOffer(
                    event_id=event.id,
                    offer_id=listing.id,
                    sale_price_paisa=price,
                    unit_cap=units,
                )
            )
    session.commit()
    return event.slug


def test_a_sale_shows_a_product_once_and_adds_up_its_sizes(
    client: TestClient, db_session: Session, shop: None
) -> None:
    slug = put_on_sale(db_session, 800, EU40=2, EU42=3)

    [item] = client.get(f"{API}/sales/{slug}").json()["items"]
    [sale] = client.get(f"{API}/sales/current").json()

    assert (item["product"]["slug"], item["units_left"]) == ("product-shoe", 5)
    assert sale["available_offers"] == 1
