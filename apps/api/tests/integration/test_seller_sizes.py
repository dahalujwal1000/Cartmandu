"""Sizes from the seller's side (ADR 0040): which size a listing is, adding sizes, and sales."""

from collections.abc import Callable, Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.modules.catalog import service as catalog_service
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import SaleEvent
from app.modules.users.models import User
from app.modules.users.service import UserRole, find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"
PASSWORD = "test-password-123"
SIZES = ("EU 9", "EU 10", "EU 11")  # as text, 10 would come before 9
NOW = datetime.now(UTC)


@pytest.fixture
def sellers(db_session: Session) -> dict[str, User]:
    """SA and SB both sell the shoe in three sizes; SA also sells a kettle."""
    records = [seller("SA"), seller("SB")]
    shoe = product(
        "SHOE", name="Walking shoe", offers=[offer("SA", 100_000, stock=30), offer("SB", 120_000)]
    )
    kettle = product("KETTLE", name="Kettle", offers=[offer("SA", 200_000, stock=8)])
    import_catalogue(
        db_session, records, [replace(shoe, sizes=SIZES), kettle], demo_password=PASSWORD
    )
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
def sa(as_user: Callable[[User], TestClient], sellers: dict[str, User]) -> TestClient:
    return as_user(sellers["SA"])


def listings(c: TestClient, **params: Any) -> list[dict[str, Any]]:
    r = c.get(f"{API}/seller/products", params=params)
    assert r.status_code == 200, r.text
    items: list[dict[str, Any]] = r.json()["items"]
    return items


def running_sale(session: Session) -> SaleEvent:
    event = SaleEvent(
        slug="dashain-sale",
        name_en="Dashain Sale",
        name_ne="दशैं सेल",
        starts_at=NOW - timedelta(hours=1),
        ends_at=NOW + timedelta(hours=5),
        created_by=make_user(session, UserRole.ADMIN).id,
    )
    session.add(event)
    session.commit()
    return event


# --- Which size it is ----------------------------------------------------------------------------


def test_every_listing_says_which_size_it_is(sa: TestClient) -> None:
    found = [(i["name_en"], i["variant_attributes"]) for i in listings(sa)]

    assert found == [
        ("Kettle", {}),
        ("Walking shoe", {"size": "EU 9"}),
        ("Walking shoe", {"size": "EU 10"}),
        ("Walking shoe", {"size": "EU 11"}),
    ]


def test_a_page_never_ends_in_the_middle_of_a_product(
    sa: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The seller edits all sizes of a product together, so all of them have to be there."""
    monkeypatch.setattr(catalog_service, "LISTING_PAGE_SIZE", 2)

    first = sa.get(f"{API}/seller/products").json()
    alone = sa.get(f"{API}/seller/products", params={"offset": 3}).json()

    assert [i["sku"] for i in first["items"]] == [
        "SKU-KETTLE",
        "SKU-SHOE-EU9",
        "SKU-SHOE-EU10",
        "SKU-SHOE-EU11",
    ]
    assert first["next_offset"] is None
    assert [i["sku"] for i in alone["items"]] == ["SKU-SHOE-EU11"]


def test_the_restock_list_says_which_size_runs_out(sa: TestClient) -> None:
    items = sa.get(f"{API}/seller/restock").json()["items"]

    sizes = sorted(i["variant_attributes"].get("size", "") for i in items)
    assert sizes == ["", "EU 10", "EU 11", "EU 9"]


def test_a_sale_lists_which_sizes_the_seller_put_in(sa: TestClient, db_session: Session) -> None:
    event = running_sale(db_session)
    ten = next(i for i in listings(sa) if i["variant_attributes"].get("size") == "EU 10")

    joined = sa.post(
        f"{API}/seller/sales/{event.id}/offers",
        json={"offer_id": ten["offer_id"], "sale_price_paisa": 80_000, "unit_cap": 5},
        headers=csrf_headers(sa),
    )
    assert joined.status_code == 201, joined.text

    [sale] = sa.get(f"{API}/seller/sales").json()
    assert [o["variant_attributes"] for o in sale["offers"]] == [{"size": "EU 10"}]


# --- All sizes at once ---------------------------------------------------------------------------


def change_all(c: TestClient, *offers: dict[str, Any]) -> Any:
    return c.patch(f"{API}/seller/offers", json={"offers": list(offers)}, headers=csrf_headers(c))


def shoes(c: TestClient) -> list[dict[str, Any]]:
    return [i for i in listings(c) if i["name_en"] == "Walking shoe"]


def test_a_seller_changes_the_price_and_the_stock_of_all_sizes_at_once(sa: TestClient) -> None:
    nine, ten, eleven = shoes(sa)

    changed = change_all(
        sa,
        {"offer_id": nine["offer_id"], "price_paisa": 90_000, "stock": 0},
        {"offer_id": ten["offer_id"], "price_paisa": 90_000, "stock": 12},
        {"offer_id": eleven["offer_id"], "price_paisa": 90_000},
    )

    assert changed.status_code == 200, changed.text
    after = [(i["price_paisa"], i["stock"]) for i in shoes(sa)]
    assert after == [(90_000, 0), (90_000, 12), (90_000, eleven["stock"])]
    assert [(i["price_paisa"], i["stock"]) for i in changed.json()] == after


def test_one_change_that_is_refused_keeps_all_sizes_as_they_were(sa: TestClient) -> None:
    before = shoes(sa)
    nine, ten = before[:2]

    refused = change_all(
        sa,
        {"offer_id": nine["offer_id"], "stock": 50},
        {"offer_id": ten["offer_id"], "delivery_days_min": 20},  # the slowest is 3 days
    )

    assert refused.status_code == 400
    assert refused.json()["code"] == "delivery_days_invalid"
    assert shoes(sa) == before


def test_another_sellers_size_cannot_be_changed_along(
    sa: TestClient, as_user: Callable[[User], TestClient], sellers: dict[str, User]
) -> None:
    before = shoes(sa)
    theirs = shoes(as_user(sellers["SB"]))[0]

    refused = change_all(
        sa,
        {"offer_id": before[0]["offer_id"], "stock": 50},
        {"offer_id": theirs["offer_id"], "stock": 0},
    )

    assert refused.status_code == 404
    assert shoes(sa) == before


def test_a_list_of_changes_needs_something_to_change_and_each_size_once(sa: TestClient) -> None:
    offer_id = shoes(sa)[0]["offer_id"]

    assert change_all(sa).status_code == 422
    assert change_all(sa, {"offer_id": offer_id}).status_code == 422
    twice = change_all(sa, {"offer_id": offer_id, "stock": 1}, {"offer_id": offer_id, "stock": 2})
    assert twice.status_code == 422
