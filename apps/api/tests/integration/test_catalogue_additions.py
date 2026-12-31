"""A deploy adds the products that are new in the catalogue files to a running shop, and changes
nothing that is there: no price, no stock, no order of the categories but for the new one."""

from dataclasses import replace
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import (
    ProductRecord,
    SellerRecord,
    add_missing_products,
    import_catalogue,
)
from app.modules.catalog.models import Offer, Product
from app.modules.catalog.repository import get_category_by_slug
from app.modules.users.models import SellerVerificationStatus
from app.modules.users.service import find_by_email
from tests.factories.catalog import offer, product, seller

API = "/api/v1"
SHOP = seller("S1")
FROCK = replace(
    product(
        "K1",
        category="Kids' Fashion",
        subcategory="Girls' Clothes",
        offers=[offer("S1", 900, stock=9)],
    ),
    sizes=("2-3 years", "4-5 years"),
    category_after="mens-fashion",
)


@pytest.fixture
def running_shop(db_session: Session) -> list[ProductRecord]:
    """Three categories. The seller has since changed the shoe's price and stock."""
    records = [
        product("W1", offers=[offer("S1", 1000, stock=20)]),
        product("W2", category="Sports", subcategory="Fitness", offers=[offer("S1", 2000)]),
        product("W3", category="Books", subcategory="Novels", offers=[offer("S1", 3000)]),
    ]
    import_catalogue(db_session, [SHOP], records, demo_password="test-password-123")
    changed = db_session.scalars(select(Offer).where(Offer.price_paisa == 1000)).one()
    changed.price_paisa, changed.stock = 1450, 3
    db_session.commit()
    return records


def categories(client: TestClient) -> list[str]:
    return [c["slug"] for c in client.get(f"{API}/categories").json()]


def terms(session: Session) -> list[tuple[object, ...]]:
    rows = session.scalars(select(Offer).order_by(Offer.price_paisa, Offer.stock)).all()
    return [(o.id, o.price_paisa, o.stock, o.updated_at) for o in rows]


def test_a_new_product_comes_with_its_sizes_offers_and_category(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    result, left_out = add_missing_products(db_session, [SHOP], [*running_shop, FROCK])

    body = client.get(f"{API}/products/product-k1").json()
    assert [v["attributes"]["size"] for v in body["variants"]] == ["2-3 years", "4-5 years"]
    assert sum(o["stock"] for v in body["variants"] for o in v["offers"]) == 9
    assert (result.products_created, result.categories_created, left_out) == (1, 2, [])


def test_what_is_there_stays_as_it_is(
    db_session: Session, running_shop: list[ProductRecord]
) -> None:
    before = terms(db_session)
    dearer = replace(running_shop[0], name_en="Other name", offers=[offer("S1", 9999)])

    add_missing_products(db_session, [SHOP], [dearer, *running_shop[1:], FROCK])

    assert [row for row in terms(db_session) if row in before] == before
    shoe = db_session.scalars(select(Product).where(Product.external_ref == "W1")).one()
    assert shoe.name_en == "Test Product W1"


def test_a_second_time_adds_nothing(db_session: Session, running_shop: list[ProductRecord]) -> None:
    add_missing_products(db_session, [SHOP], [*running_shop, FROCK])
    before = terms(db_session)

    result, _ = add_missing_products(db_session, [SHOP], [*running_shop, FROCK])

    assert (result.products_created, result.categories_created, result.offers_created) == (0, 0, 0)
    assert terms(db_session) == before


def test_a_new_category_takes_its_place_and_the_others_keep_their_order(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    assert categories(client) == ["mens-fashion", "sports", "books"]

    add_missing_products(db_session, [SHOP], [*running_shop, FROCK])

    assert categories(client) == ["mens-fashion", "kids-fashion", "sports", "books"]


def test_a_place_that_an_admin_chose_later_stays(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    import_catalogue(db_session, [SHOP], [*running_shop, FROCK], demo_password="test-password-123")
    assert categories(client) == ["mens-fashion", "kids-fashion", "sports", "books"]
    boots = replace(FROCK, ref="K2", sku="SKU-K2", slug="product-k2", subcategory_slug="kids-boots")
    kids = get_category_by_slug(db_session, "kids-fashion")
    assert kids is not None
    kids.sort_order = 99
    db_session.commit()

    add_missing_products(db_session, [SHOP], [*running_shop, FROCK, boots])

    assert categories(client) == ["mens-fashion", "sports", "books", "kids-fashion"]


@pytest.mark.parametrize("state", ["rejected", "deactivated"])
def test_a_seller_whom_an_admin_stopped_gets_no_new_listings(
    db_session: Session, running_shop: list[ProductRecord], state: str
) -> None:
    owner = find_by_email(db_session, SHOP.email)
    assert owner is not None and owner.seller_profile is not None
    if state == "rejected":
        owner.seller_profile.verification_status = SellerVerificationStatus.REJECTED
    else:
        owner.is_active = False
    db_session.commit()

    result, left_out = add_missing_products(db_session, [SHOP], [*running_shop, FROCK])

    assert (result.offers_created, left_out) == (0, ["K1"])


def test_a_seller_who_is_not_in_the_shop_is_left_out(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    gone: SellerRecord = seller("S2")
    both = replace(FROCK, offers=[*FROCK.offers, offer("S2", 800)])
    only_gone = replace(
        product("K3", offers=[offer("S2", 700)]), category_slug="toys", category_name_en="Toys"
    )

    result, left_out = add_missing_products(
        db_session, [SHOP, gone], [*running_shop, both, only_gone]
    )

    body = client.get(f"{API}/products/product-k1").json()
    assert {o["seller_name"] for v in body["variants"] for o in v["offers"]} == {"Test Pasal S1"}
    assert client.get(f"{API}/products/product-k3").status_code == 404
    assert (result.products_created, result.sellers_created) == (1, 0)
    assert left_out == ["K3"]
    assert "toys" not in categories(client)


def test_an_address_that_a_seller_uses_already_does_not_stop_the_deploy(
    db_session: Session, running_shop: list[ProductRecord]
) -> None:
    same_address = replace(FROCK, slug="product-w1")

    result, left_out = add_missing_products(db_session, [SHOP], [*running_shop, same_address])

    assert (result.products_created, left_out) == (0, ["K1"])


def test_a_product_that_was_removed_does_not_come_back(
    client: TestClient, db_session: Session, running_shop: list[ProductRecord]
) -> None:
    shoe = db_session.scalars(select(Product).where(Product.external_ref == "W1")).one()
    shoe.deleted_at = datetime.now(UTC)
    db_session.commit()

    result, left_out = add_missing_products(db_session, [SHOP], running_shop)

    assert (result.products_created, left_out) == (0, [])
    assert client.get(f"{API}/products/product-w1").status_code == 404


def test_an_empty_shop_stays_empty(db_session: Session) -> None:
    result, left_out = add_missing_products(db_session, [SHOP], [FROCK])

    assert (result.products_created, left_out) == (0, ["K1"])
    assert db_session.scalar(select(func.count()).select_from(Product)) == 0
