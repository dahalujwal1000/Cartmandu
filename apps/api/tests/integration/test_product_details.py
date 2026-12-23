"""A seller corrects the product they added: its names, brand, description and MRP."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Product
from app.modules.users.models import User
from app.modules.users.service import find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers

API = "/api/v1"
NEW = {
    "name_en": "Lokta notbook",
    "category": "home",
    "brand": "Himali",
    "description": "Handmade paper",
    "price_paisa": 45_000,
    "mrp_paisa": 50_000,
    "stock": 12,
}


@pytest.fixture
def sellers(db_session: Session) -> dict[str, User]:
    records = [seller("SA"), seller("SB")]
    kettle = product("KETTLE", name="Kettle", category="Home", offers=[offer("SA", 200_000)])
    import_catalogue(db_session, records, [kettle], demo_password=DEFAULT_PASSWORD)
    found = {r.ref: find_by_email(db_session, r.email) for r in records}
    return {ref: user for ref, user in found.items() if user is not None}


@pytest.fixture
def sa(as_user: Callable[..., TestClient], sellers: dict[str, User]) -> TestClient:
    return as_user(sellers["SA"])


@pytest.fixture
def notebook(sa: TestClient) -> dict[str, Any]:
    """A product that SA added, with a mistake in its name."""
    r = sa.post(f"{API}/seller/products", json=NEW, headers=csrf_headers(sa))
    assert r.status_code == 201, r.text
    listing: dict[str, Any] = r.json()
    return listing


def change(c: TestClient, offer_id: str, **details: Any) -> tuple[int, Any]:
    r = c.patch(f"{API}/seller/offers/{offer_id}/details", json=details, headers=csrf_headers(c))
    return r.status_code, r.json()


def shown(c: TestClient, listing: dict[str, Any]) -> dict[str, Any]:
    page: dict[str, Any] = c.get(f"{API}/products/{listing['product_slug']}").json()
    return page


def stored(session: Session, listing: dict[str, Any]) -> Product:
    session.expire_all()
    return session.scalars(select(Product).where(Product.slug == listing["product_slug"])).one()


def test_a_mistake_in_a_new_product_can_be_corrected(
    sa: TestClient, notebook: dict[str, Any]
) -> None:
    status, listing = change(
        sa,
        notebook["offer_id"],
        name_en="Lokta  notebook ",
        name_ne="लोक्ता कापी",
        brand="Himali Crafts",
        description="Handmade paper\n120 pages",
        mrp_paisa=60_000,
    )

    assert status == 200, listing
    assert (listing["name_en"], listing["name_ne"]) == ("Lokta notebook", "लोक्ता कापी")
    page = shown(sa, notebook)  # the same address: links to it stay good
    assert page["name_en"] == "Lokta notebook"
    assert page["brand"] == "Himali Crafts"
    assert page["description"] == "Handmade paper\n120 pages"
    assert page["mrp_paisa"] == 60_000


def test_only_what_is_sent_changes_and_null_empties_it(
    sa: TestClient, notebook: dict[str, Any]
) -> None:
    assert change(sa, notebook["offer_id"], brand=None)[0] == 200

    page = shown(sa, notebook)
    assert page["brand"] is None
    assert (page["name_en"], page["description"]) == ("Lokta notbook", "Handmade paper")
    assert page["mrp_paisa"] == 50_000


def test_the_name_stays_once_buyers_have_reviewed_it(
    sa: TestClient, notebook: dict[str, Any], db_session: Session
) -> None:
    """Otherwise good reviews could be moved to another product."""
    stored(db_session, notebook).rating_count = 1
    db_session.commit()

    status, problem = change(sa, notebook["offer_id"], name_en="Leather wallet")
    same, _ = change(sa, notebook["offer_id"], name_en="Lokta notbook", name_ne="लोक्ता कापी")

    assert (status, problem["code"]) == (409, "name_is_fixed")
    assert same == 200
    page = shown(sa, notebook)
    assert (page["name_en"], page["name_ne"]) == ("Lokta notbook", "लोक्ता कापी")


def test_the_mrp_cannot_go_below_a_price_it_is_sold_at(
    sa: TestClient, notebook: dict[str, Any]
) -> None:
    status, problem = change(sa, notebook["offer_id"], mrp_paisa=44_000)

    assert (status, problem["code"]) == (400, "mrp_below_price")
    assert shown(sa, notebook)["mrp_paisa"] == 50_000


def test_a_product_that_someone_else_added_cannot_be_changed(
    sa: TestClient,
    as_user: Callable[..., TestClient],
    sellers: dict[str, User],
    notebook: dict[str, Any],
) -> None:
    sb = as_user(sellers["SB"])
    joined = sb.post(
        f"{API}/seller/products/{notebook['product_slug']}/offers",
        json={"price_paisa": 44_000, "stock": 3},
        headers=csrf_headers(sb),
    ).json()

    own_offer, problem = change(sb, joined[0]["offer_id"], name_en="Something else")
    not_theirs, missing = change(sb, notebook["offer_id"], name_en="Something else")

    assert (own_offer, problem["code"]) == (403, "details_not_yours")
    assert (not_theirs, missing["code"]) == (404, "offer_not_found")
    assert shown(sa, notebook)["name_en"] == "Lokta notbook"


@pytest.mark.parametrize("details", [{}, {"name_en": None}, {"name_en": " x "}, {"stock": 5}])
def test_an_empty_or_wrong_request_is_refused(
    sa: TestClient, notebook: dict[str, Any], details: dict[str, Any]
) -> None:
    assert change(sa, notebook["offer_id"], **details)[0] == 422
