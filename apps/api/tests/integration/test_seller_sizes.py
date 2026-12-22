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


# --- A new product with sizes --------------------------------------------------------------------

NEW_SHOE = {
    "name_en": "Himal trek boot",
    "category": "mens-fashion-footwear",
    "price_paisa": 350_000,
    "delivery_fee_paisa": 10_000,
    "sku": "BOOT",
}


def create(c: TestClient, **fields: Any) -> Any:
    return c.post(f"{API}/seller/products", json={**NEW_SHOE, **fields}, headers=csrf_headers(c))


def shop_page(c: TestClient, slug: str) -> list[tuple[str, str, list[int]]]:
    """What a buyer can choose: the size, its SKU and the stock at each seller."""
    variants = c.get(f"{API}/products/{slug}").json()["variants"]
    return [
        (v["attributes"].get("size", ""), v["sku"], [o["stock"] for o in v["offers"]])
        for v in variants
    ]


def test_a_new_product_comes_in_sizes_with_a_stock_each(sa: TestClient) -> None:
    sizes = [{"size": "42", "stock": 3}, {"size": "eu 41", "stock": 0}, {"size": "EU 9"}]
    sizes[2]["stock"] = 7

    created = create(sa, sizes=sizes)

    assert created.status_code == 201, created.text
    slug = created.json()["product_slug"]
    assert shop_page(sa, slug) == [
        ("EU 9", "BOOT-EU9", [7]),
        ("EU 41", "BOOT-EU41", [0]),
        ("EU 42", "BOOT-EU42", [3]),
    ]
    mine = [i for i in listings(sa) if i["product_slug"] == slug]
    assert {(i["price_paisa"], i["delivery_fee_paisa"]) for i in mine} == {(350_000, 10_000)}


def test_a_new_product_has_one_stock_or_sizes_and_not_both(sa: TestClient) -> None:
    assert create(sa).status_code == 422
    assert create(sa, stock=5, sizes=[{"size": "41", "stock": 5}]).status_code == 422
    assert create(sa, sizes=[{"size": "  ", "stock": 5}]).status_code == 422
    assert create(sa, sizes=[{"size": "EU 41", "stock": -1}]).status_code == 422
    too_many = [{"size": f"{n} cm", "stock": 1} for n in range(31)]
    assert create(sa, sizes=too_many).status_code == 422
    assert create(sa, stock=5).status_code == 201


def test_the_same_size_twice_is_refused_however_it_is_written(sa: TestClient) -> None:
    refused = create(sa, sizes=[{"size": "41", "stock": 1}, {"size": "eu41", "stock": 2}])

    assert refused.status_code == 409
    assert refused.json()["code"] == "size_taken"
    assert "EU 41" in refused.json()["detail"]
    assert listings(sa, q="Himal") == []


def test_a_chosen_sku_may_not_end_up_as_one_that_exists(sa: TestClient) -> None:
    refused = create(sa, sku="SKU-SHOE", sizes=[{"size": "EU 9", "stock": 1}])

    assert refused.status_code == 409
    assert refused.json()["code"] == "sku_taken"


# --- More sizes for a product that is on sale ----------------------------------------------------


def add_sizes(c: TestClient, offer_id: str, *sizes: tuple[str, int]) -> Any:
    body = {"sizes": [{"size": size, "stock": stock} for size, stock in sizes]}
    return c.post(f"{API}/seller/offers/{offer_id}/sizes", json=body, headers=csrf_headers(c))


def test_a_seller_adds_a_size_to_their_product_on_the_same_terms(sa: TestClient) -> None:
    boot = create(sa, sizes=[{"size": "EU 41", "stock": 3}, {"size": "EU 42", "stock": 4}]).json()

    added = add_sizes(sa, boot["offer_id"], ("43", 5), ("EU 40", 0))

    assert added.status_code == 201, added.text
    assert shop_page(sa, boot["product_slug"]) == [
        ("EU 40", "BOOT-EU40", [0]),
        ("EU 41", "BOOT-EU41", [3]),
        ("EU 42", "BOOT-EU42", [4]),
        ("EU 43", "BOOT-EU43", [5]),
    ]
    new = [i for i in added.json() if i["variant_attributes"]["size"] == "EU 43"]
    assert [(i["price_paisa"], i["delivery_fee_paisa"]) for i in new] == [(350_000, 10_000)]


def test_a_product_that_had_no_sizes_gets_them_and_keeps_its_price_history(
    sa: TestClient, client: TestClient
) -> None:
    boot = create(sa, stock=9).json()
    slug = boot["product_slug"]
    path = f"{API}/products/{slug}"
    history = client.get(path).json()["price_history"]

    added = add_sizes(sa, boot["offer_id"], ("41", 4), ("42", 5))

    assert added.status_code == 201, added.text
    assert shop_page(client, slug) == [("EU 41", "BOOT-EU41", [4]), ("EU 42", "BOOT-EU42", [5])]
    assert client.get(path).json()["price_history"] == history
    assert [i["sku"] for i in listings(sa, q="Himal")] == ["BOOT-EU41", "BOOT-EU42"]


def test_a_cart_with_the_old_listing_is_not_given_a_size(
    sa: TestClient, client: TestClient
) -> None:
    boot = create(sa, stock=9).json()
    in_cart = client.post(f"{API}/cart/items", json={"offer_id": boot["offer_id"], "quantity": 1})
    assert in_cart.status_code in (200, 201), in_cart.text

    assert add_sizes(sa, boot["offer_id"], ("41", 4)).status_code == 201

    [group] = client.get(f"{API}/cart").json()["groups"]
    [line] = group["items"]
    assert line["variant_attributes"] == {}
    assert client.get(f"{API}/cart").json()["can_checkout"] is False


def test_the_listing_that_sizes_replaced_does_not_come_back(
    sa: TestClient, client: TestClient
) -> None:
    """It stays for the cart that points at it. A form that was still open can't sell it again."""
    boot = create(sa, stock=9).json()
    client.post(f"{API}/cart/items", json={"offer_id": boot["offer_id"], "quantity": 1})
    assert add_sizes(sa, boot["offer_id"], ("41", 4)).status_code == 201
    back = {"offer_id": boot["offer_id"], "stock": 5, "is_active": True}

    saved = sa.patch(
        f"{API}/seller/offers/{boot['offer_id']}",
        json={"stock": 5, "is_active": True},
        headers=csrf_headers(sa),
    )
    saved_together = change_all(sa, back)

    assert saved.status_code == 404
    assert saved_together.status_code == 404
    assert add_sizes(sa, boot["offer_id"], ("42", 4)).status_code == 404
    assert shop_page(client, boot["product_slug"]) == [("EU 41", "BOOT-EU41", [4])]


def test_a_size_that_is_there_already_is_refused(sa: TestClient) -> None:
    boot = create(sa, sizes=[{"size": "EU 41", "stock": 3}]).json()

    refused = add_sizes(sa, boot["offer_id"], ("40", 1), ("41", 5))

    assert refused.status_code == 409
    assert refused.json()["code"] == "size_taken"
    assert shop_page(sa, boot["product_slug"]) == [("EU 41", "BOOT-EU41", [3])]


def test_a_product_has_at_most_30_sizes(sa: TestClient) -> None:
    boot = create(sa, sizes=[{"size": f"{n} cm", "stock": 1} for n in range(1, 30)]).json()

    assert add_sizes(sa, boot["offer_id"], ("30 cm", 1), ("31 cm", 1)).status_code == 400
    assert add_sizes(sa, boot["offer_id"], ("30 cm", 1)).status_code == 201


def test_only_the_seller_who_added_the_product_gives_it_sizes(sa: TestClient) -> None:
    catalogue_shoe = shoes(sa)[0]

    refused = add_sizes(sa, catalogue_shoe["offer_id"], ("EU 12", 5))

    assert refused.status_code == 403
    assert refused.json()["code"] == "sizes_not_yours"
    assert catalogue_shoe["can_add_sizes"] is False


def test_a_product_that_another_shop_sells_too_keeps_its_one_size(
    sa: TestClient, as_user: Callable[[User], TestClient], sellers: dict[str, User]
) -> None:
    """The shop can't know how many of each size the other one has."""
    boot = create(sa, stock=9).json()
    sb = as_user(sellers["SB"])
    joined = sb.post(
        f"{API}/seller/products/import?dry_run=false",
        content=b"sku,price_npr,stock\r\nBOOT,3400,2\r\n",
        headers={**csrf_headers(sb), "Content-Type": "text/csv"},
    )
    assert joined.json()["applied"], joined.text

    refused = add_sizes(sa, boot["offer_id"], ("41", 4))

    assert refused.status_code == 409
    assert refused.json()["code"] == "product_shared"
    assert shop_page(sa, boot["product_slug"]) == [("", "BOOT", [2, 9])]
