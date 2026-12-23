"""What a seller's product still lacks, and products that the shop may have already."""

from collections.abc import Callable
from itertools import product as every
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
PHOTO = {"url": "/a.webp", "thumb": "/a.webp", "alt": "x", "source": "upload"}
LONG = "Handmade paper from the Himalayas. 120 pages, A5. Stitched by hand."


@pytest.fixture
def sellers(db_session: Session) -> dict[str, User]:
    """SA sells a kettle and a phone from the shop's own catalogue."""
    records = [seller("SA"), seller("SB")]
    names = {
        "KETTLE": "Himali Steel Kettle 2L",
        "PHONE": "Xiaomi Redmi Note 13 (8GB/256GB)",
        "SHOES": "Goldstar G10 Sports Shoes",
        "CLASSIC": "Goldstar 032 Classic Shoes",
    }
    products = [
        product(ref, name=name, category="Home", offers=[offer("SA", 200_000)])
        for ref, name in names.items()
    ]
    import_catalogue(db_session, records, products, demo_password=DEFAULT_PASSWORD)
    found = {r.ref: find_by_email(db_session, r.email) for r in records}
    return {ref: user for ref, user in found.items() if user is not None}


@pytest.fixture
def sb(as_user: Callable[..., TestClient], sellers: dict[str, User]) -> TestClient:
    return as_user(sellers["SB"])


def add(c: TestClient, name: str, **more: Any) -> dict[str, Any]:
    body = {"name_en": name, "category": "home", "price_paisa": 45_000}
    stock = {} if "sizes" in more else {"stock": 5}
    r = c.post(f"{API}/seller/products", json=body | stock | more, headers=csrf_headers(c))
    assert r.status_code == 201, r.text
    listing: dict[str, Any] = r.json()
    return listing


def listings(c: TestClient, view: str = "all", offset: int = 0) -> dict[str, Any]:
    r = c.get(f"{API}/seller/products", params={"view": view, "offset": offset})
    assert r.status_code == 200, r.text
    page: dict[str, Any] = r.json()
    return page


def every_listing(c: TestClient, view: str = "all") -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset: int | None = 0
    while offset is not None:
        page = listings(c, view, offset)
        found += page["items"]
        offset = page["next_offset"]
    return found


def similar(c: TestClient, name: str) -> list[tuple[str, bool]]:
    r = c.get(f"{API}/seller/products/similar", params={"name": name})
    assert r.status_code == 200, r.text
    return [(p["name_en"], p["yours"]) for p in r.json()]


# --- What to add ---------------------------------------------------------------------------------


def test_a_bare_product_says_what_to_add_until_nothing_is_missing(
    sb: TestClient, db_session: Session
) -> None:
    listing = add(sb, "Lokta notebook")
    assert listing["to_add"] == ["photos", "description", "name_ne"]

    r = sb.patch(
        f"{API}/seller/offers/{listing['offer_id']}/details",
        json={"name_ne": "लोक्ता कापी", "description": LONG},
        headers=csrf_headers(sb),
    )
    assert r.json()["to_add"] == ["photos"]

    stored = db_session.scalars(
        select(Product).where(Product.slug == listing["product_slug"])
    ).one()
    stored.images = [PHOTO] * 3
    db_session.commit()
    assert listings(sb)["items"][0]["to_add"] == []


def test_the_view_to_improve_has_only_what_the_seller_can_improve(
    sb: TestClient, sellers: dict[str, User], as_user: Callable[..., TestClient]
) -> None:
    """A product counts once, however many sizes it has."""
    add(sb, "Lokta notebook")
    add(sb, "Wool socks", sizes=[{"size": "S", "stock": 1}, {"size": "M", "stock": 2}])

    page = listings(sb, "to_improve")

    assert [i["name_en"] for i in page["items"]] == ["Lokta notebook", "Wool socks", "Wool socks"]
    assert page["counts"]["to_improve"] == 2
    # The shop's own catalogue has few photos too, but SA can't change it.
    sa = as_user(sellers["SA"])
    assert listings(sa, "to_improve")["items"] == []
    assert listings(sa)["counts"]["to_improve"] == 0
    assert all(i["to_add"] == [] for i in listings(sa)["items"])


def test_the_list_and_the_view_follow_the_same_rules(sb: TestClient, db_session: Session) -> None:
    cases = every((0, 2, 3), (None, "", LONG[:59], LONG[:60]), (None, "", "कापी"))
    for n, (photos, description, name_ne) in enumerate(cases):
        listing = add(sb, f"Thing {n:02}")
        stored = db_session.scalars(
            select(Product).where(Product.slug == listing["product_slug"])
        ).one()
        stored.images, stored.description, stored.name_ne = [PHOTO] * photos, description, name_ne
    db_session.commit()

    lacking = {i["name_en"] for i in every_listing(sb) if i["to_add"]}
    in_view = {i["name_en"] for i in every_listing(sb, "to_improve")}

    assert len(lacking) == 3 * 4 * 3 - 1  # one has everything
    assert in_view == lacking


# --- The shop may have it already ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("typed", "found"),
    [
        ("goldstar g10 shoes", ["Goldstar G10 Sports Shoes", "Goldstar 032 Classic Shoes"]),
        ("Redmi Note 13", ["Xiaomi Redmi Note 13 (8GB/256GB)"]),
        ("HIMALI STEEL KETTLE", ["Himali Steel Kettle 2L"]),
        ("Steel bottle", []),
        ("Lokta notebook", []),
    ],
)
def test_products_with_nearly_the_same_name(sb: TestClient, typed: str, found: list[str]) -> None:
    assert similar(sb, typed) == [(name, False) for name in found]


def test_similar_products_say_which_the_seller_has_already(sb: TestClient) -> None:
    listing = add(sb, "Lokta notebook")
    r = sb.patch(
        f"{API}/seller/offers/{listing['offer_id']}",
        json={"is_active": False},
        headers=csrf_headers(sb),
    )
    assert r.status_code == 200

    assert similar(sb, "lokta note book") == [("Lokta notebook", True)]


def test_similar_products_are_for_sellers(client: TestClient) -> None:
    r = client.get(f"{API}/seller/products/similar", params={"name": "Kettle"})
    assert r.status_code == 401
