"""A seller sells a product that the shop already has: an offer beside the others."""

from collections.abc import Callable, Iterator
from dataclasses import replace
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.modules.catalog.importing import import_catalogue
from app.modules.users.models import User
from app.modules.users.service import UserRole, find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"
PASSWORD = "test-password-123"
KETTLE, SHOE = "product-kettle", "product-shoe"
TERMS = {"price_paisa": 190_000, "delivery_fee_paisa": 10_000}


@pytest.fixture
def sellers(db_session: Session) -> dict[str, User]:
    """SA added a kettle and a shoe in three sizes. SB is verified and sells neither."""
    records = [seller("SA"), seller("SB")]
    kettle = product("KETTLE", name="Kettle", offers=[offer("SA", 200_000, stock=8)])
    shoe = product("SHOE", name="Walking shoe", offers=[offer("SA", 100_000, stock=30)])
    products = [
        replace(kettle, mrp_paisa=250_000),
        replace(shoe, sizes=("EU 9", "EU 10", "EU 11")),
    ]
    import_catalogue(db_session, records, products, demo_password=PASSWORD)
    found = {r.ref: find_by_email(db_session, r.email) for r in records}
    return {ref: user for ref, user in found.items() if user is not None}


@pytest.fixture
def as_user(app: FastAPI, db_session: Session) -> Iterator[Callable[[User], TestClient]]:
    app.dependency_overrides[get_db] = lambda: db_session
    opened: list[TestClient] = []

    def make(user: User) -> TestClient:
        c = TestClient(app)
        c.__enter__()
        opened.append(c)
        login(c, user, PASSWORD)
        return c

    yield make
    for c in opened:
        c.__exit__(None, None, None)
    app.dependency_overrides.clear()


@pytest.fixture
def sb(as_user: Callable[[User], TestClient], sellers: dict[str, User]) -> TestClient:
    return as_user(sellers["SB"])


def sell(c: TestClient, slug: str, **body: Any) -> tuple[int, Any]:
    r = c.post(f"{API}/seller/products/{slug}/offers", json=TERMS | body, headers=csrf_headers(c))
    return r.status_code, r.json()


def mine(c: TestClient) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = c.get(f"{API}/seller/products").json()["items"]
    return items


def test_the_offer_stands_beside_that_of_the_other_shop(sb: TestClient) -> None:
    status, listings = sell(sb, KETTLE, stock=5)

    assert status == 201
    assert [(i["name_en"], i["price_paisa"], i["stock"]) for i in listings] == [
        ("Kettle", 190_000, 5)
    ]
    # The product stays what its own seller made of it.
    assert (listings[0]["can_edit_photos"], listings[0]["can_add_sizes"]) == (False, False)
    offers = sb.get(f"{API}/products/{KETTLE}").json()["variants"][0]["offers"]
    assert [(o["price_paisa"], o["delivery_fee_paisa"]) for o in offers] == [
        (190_000, 10_000),
        (200_000, 0),
    ]


def test_only_the_sizes_that_the_seller_has(sb: TestClient) -> None:
    status, listings = sell(
        sb, SHOE, sizes=[{"size": "eu 11", "stock": 2}, {"size": "EU 9", "stock": 4}]
    )

    assert status == 201
    assert [(i["variant_attributes"]["size"], i["stock"]) for i in listings] == [
        ("EU 9", 4),
        ("EU 11", 2),
    ]
    variants = sb.get(f"{API}/products/{SHOE}").json()["variants"]
    assert [(v["attributes"]["size"], len(v["offers"])) for v in variants] == [
        ("EU 9", 2),
        ("EU 10", 1),
        ("EU 11", 2),
    ]


def test_a_missing_size_can_be_added_later(sb: TestClient) -> None:
    assert sell(sb, SHOE, sizes=[{"size": "EU 9", "stock": 4}])[0] == 201

    assert sell(sb, SHOE, sizes=[{"size": "EU 10", "stock": 1}])[0] == 201

    assert [i["variant_attributes"]["size"] for i in mine(sb)] == ["EU 9", "EU 10"]


def test_nothing_can_be_listed_twice(sb: TestClient) -> None:
    listing = sell(sb, KETTLE, stock=5)[1][0]
    hidden = sb.patch(
        f"{API}/seller/offers/{listing['offer_id']}",
        json={"is_active": False},
        headers=csrf_headers(sb),
    )
    assert hidden.status_code == 200

    status, problem = sell(sb, KETTLE, stock=9)

    assert (status, problem["code"]) == (409, "already_selling")
    assert [i["stock"] for i in mine(sb)] == [5]


@pytest.mark.parametrize(
    ("slug", "body", "status", "code"),
    [
        (SHOE, {"stock": 5}, 400, "sizes_needed"),
        (SHOE, {"sizes": [{"size": "EU 45", "stock": 5}]}, 400, "unknown_size"),
        (KETTLE, {"sizes": [{"size": "M", "stock": 5}]}, 400, "unknown_size"),
        (
            SHOE,
            {"sizes": [{"size": "EU 9", "stock": 1}, {"size": "eu9", "stock": 2}]},
            409,
            "size_taken",
        ),
        (KETTLE, {"stock": 5, "price_paisa": 250_100}, 400, "price_above_mrp"),
        (KETTLE, {}, 422, "validation_error"),
    ],
)
def test_what_does_not_fit_the_product_is_refused(
    sb: TestClient, slug: str, body: dict[str, Any], status: int, code: str
) -> None:
    answer, problem = sell(sb, slug, **body)

    assert (answer, problem["code"]) == (status, code)
    assert mine(sb) == []


def test_an_unknown_product_is_not_found(sb: TestClient) -> None:
    status, problem = sell(sb, "no-such-product", stock=5)

    assert (status, problem["code"]) == (404, "product_not_found")


def test_a_shop_has_to_be_verified_first(
    sellers: dict[str, User], as_user: Callable[[User], TestClient], db_session: Session
) -> None:
    new = as_user(make_user(db_session, UserRole.SELLER, password=PASSWORD))

    status, problem = sell(new, KETTLE, stock=5)

    assert (status, problem["code"]) == (403, "seller_not_verified")
