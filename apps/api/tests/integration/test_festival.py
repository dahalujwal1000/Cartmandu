# ruff: noqa: F811 (fixtures shared from test_sales and test_reviews)
"""The shop's festival look and shelf (ADR 0038): one choice by an admin, and what to buy for a
festival with each product's own last day to order."""

import uuid
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import OfferRecord, ProductRecord, import_catalogue
from app.modules.catalog.models import Offer, Product
from app.modules.users.models import User, UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user  # noqa: F401
from tests.integration.test_sales import (  # noqa: F401
    SELLER_PASSWORD,
    admin,
    as_seller,
    create_event,
    opt_in,
)

API = "/api/v1"
LOOK = f"{API}/festival/look"
ADMIN_LOOK = f"{API}/admin/festival/look"
PICKS = f"{API}/festival/picks"
TODAY = datetime.now(UTC).astimezone(ZoneInfo("Asia/Kathmandu")).date()


def choose(who: TestClient, look: str) -> Any:
    return who.put(ADMIN_LOOK, json={"look": look}, headers=csrf_headers(who))


# --- The look ------------------------------------------------------------------------------------


def test_shop_follows_the_calendar_until_an_admin_chooses(
    client: TestClient, admin: TestClient
) -> None:
    assert client.get(LOOK).json() == {"look": "calendar"}
    response = choose(admin, "holi")
    assert response.status_code == 200, response.text
    assert response.json() == {"look": "holi"}
    assert client.get(LOOK).json() == {"look": "holi"}


@pytest.mark.parametrize("look", ["classic", "calendar", "teej"])
def test_a_later_choice_replaces_the_earlier_one(
    client: TestClient, admin: TestClient, look: str
) -> None:
    choose(admin, "dashain")
    assert choose(admin, look).status_code == 200
    assert client.get(LOOK).json() == {"look": look}


def test_every_change_of_look_is_in_the_audit_log(admin: TestClient) -> None:
    choose(admin, "tihar")
    choose(admin, "tihar")  # the same again changes nothing
    choose(admin, "calendar")
    log = admin.get(f"{API}/admin/audit-log", params={"entity_type": "festival_look"}).json()
    assert [(row["action"], row["details"]) for row in log["items"]] == [
        ("festival_look_set", {"look": "calendar", "before": "tihar"}),
        ("festival_look_set", {"look": "tihar", "before": "calendar"}),
    ]


def test_an_unknown_look_is_refused(admin: TestClient) -> None:
    assert choose(admin, "halloween").status_code == 422


def test_only_an_admin_may_choose_the_look(
    client: TestClient, db_session: Session, as_user: Callable[[User], TestClient]
) -> None:
    assert client.put(ADMIN_LOOK, json={"look": "holi"}).status_code == 401
    for role in (UserRole.BUYER, UserRole.RIDER):
        assert choose(as_user(make_user(db_session, role)), "holi").status_code == 403


# --- The shelf -----------------------------------------------------------------------------------


def lights(ref: str, *offers: OfferRecord, name: str = "Decorative LED String Lights") -> Any:
    """Something Tihar's shelf shows."""
    return product(
        ref,
        offers=list(offers) or [offer("S1", 100_000)],
        category="Home Lifestyle",
        subcategory="Lighting Decor",
        name=name,
    )


def saree(ref: str, *offers: OfferRecord) -> Any:
    return product(
        ref,
        offers=list(offers) or [offer("S1", 300_000)],
        category="Womens Fashion",
        subcategory="Ethnic Wear",
        name="Silk Saree",
    )


def stock(session: Session, *products: ProductRecord) -> None:
    import_catalogue(
        session, [seller("S1"), seller("S2")], list(products), demo_password=SELLER_PASSWORD
    )


def picks(client: TestClient, theme: str = "tihar", **params: Any) -> Any:
    response = client.get(PICKS, params={"theme": theme, **params})
    assert response.status_code == 200, response.text
    return response.json()


def slugs(body: Any) -> list[str]:
    return [item["product"]["slug"] for item in body["items"]]


def in_days(days: int) -> date:
    return TODAY + timedelta(days=days)


def test_the_shelf_holds_what_people_buy_for_that_festival(
    client: TestClient, db_session: Session
) -> None:
    shoes = product("SHOE", offers=[offer("S1", 200_000)], name="Running Shoes")
    clock = lights("CLOCK", name="Wall Clock")  # the right category, the wrong thing
    stock(db_session, lights("LAMP"), saree("SAREE"), shoes, clock)
    assert sorted(slugs(picks(client))) == ["product-lamp", "product-saree"]


def test_each_pick_says_the_last_day_to_order_for_the_shoppers_district(
    client: TestClient, db_session: Session
) -> None:
    stock(db_session, lights("LAMP"))  # 2 to 3 days from Kathmandu
    by = in_days(20)

    def last_day(district: str) -> str:
        [item] = picks(client, by=by, district=district)["items"]
        return str(item["order_by"])

    assert last_day("Kathmandu") == str(by - timedelta(days=3))
    assert last_day("Gorkha") == str(by - timedelta(days=5))  # hills: 2 days more
    assert last_day("Humla") == str(by - timedelta(days=9))  # remote: up to 6 days more


def test_dates_are_for_kathmandu_until_the_shopper_says_where(
    client: TestClient, db_session: Session
) -> None:
    stock(db_session, lights("LAMP"))
    body = picks(client, by=in_days(20))
    assert body["district"] == "Kathmandu"
    assert body["items"][0]["order_by"] == str(in_days(17))


def test_a_product_that_cannot_arrive_in_time_leaves_the_shelf(
    client: TestClient, db_session: Session
) -> None:
    slow = replace(offer("S1", 100_000), delivery_days_max=7)
    stock(db_session, lights("QUICK"), lights("SLOW", slow))
    assert sorted(slugs(picks(client, by=in_days(7)))) == ["product-quick", "product-slow"]
    assert slugs(picks(client, by=in_days(6))) == ["product-quick"]
    [last_chance] = picks(client, by=in_days(3))["items"]
    assert last_chance["order_by"] == str(TODAY)
    assert picks(client, by=in_days(2))["items"] == []


def test_a_festival_without_a_date_shows_ideas_without_dates(
    client: TestClient, db_session: Session
) -> None:
    stock(db_session, lights("LAMP"))
    [item] = picks(client)["items"]
    assert item["order_by"] is None


def test_the_date_belongs_to_the_seller_whose_price_is_shown(
    client: TestClient, db_session: Session
) -> None:
    cheap_and_slow = replace(offer("S1", 90_000), delivery_days_max=7)
    quick_but_dear = replace(offer("S2", 110_000), delivery_days_max=2)
    cheapest_sold_out = offer("S2", 50_000, stock=0)
    stock(
        db_session,
        lights("LAMP", cheap_and_slow, quick_but_dear),
        lights("CANDLE", cheapest_sold_out, offer("S1", 80_000), name="Jar Candles"),
    )
    items = {i["product"]["slug"]: i for i in picks(client, by=in_days(20))["items"]}

    lamp = items["product-lamp"]
    assert lamp["product"]["best_price_paisa"] == 90_000
    assert lamp["order_by"] == str(in_days(13))
    chosen = db_session.scalar(select(Offer).where(Offer.id == lamp["offer_id"]))
    assert chosen is not None and chosen.price_paisa == 90_000

    candle = items["product-candle"]
    assert candle["product"]["best_price_paisa"] == 80_000
    assert candle["order_by"] == str(in_days(17))


def test_a_running_sale_price_counts_when_the_cheapest_seller_is_picked(
    client: TestClient,
    db_session: Session,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
) -> None:
    slow = replace(offer("S1", 100_000), delivery_days_max=7)
    stock(db_session, lights("LAMP", slow, offer("S2", 110_000)))
    reduced = db_session.scalars(select(Offer).where(Offer.price_paisa == 110_000)).one()
    now = datetime.now(UTC)
    event = create_event(admin, now - timedelta(hours=1), now + timedelta(hours=5))
    joined = opt_in(as_seller(reduced.id), event["id"], reduced.id, 90_000)
    assert joined.status_code == 201, joined.text

    [item] = picks(client, by=in_days(20))["items"]
    assert item["product"]["best_price_paisa"] == 90_000
    assert (item["offer_id"], item["order_by"]) == (str(reduced.id), str(in_days(17)))


def test_sold_out_and_withdrawn_products_stay_off_the_shelf(
    client: TestClient, db_session: Session
) -> None:
    stock(db_session, lights("LAMP"), lights("EMPTY", offer("S1", 90_000, stock=0)), lights("GONE"))
    gone = db_session.scalar(select(Product).where(Product.slug == "product-gone"))
    assert gone is not None
    gone.deleted_at = datetime.now(UTC)
    db_session.flush()
    assert slugs(picks(client)) == ["product-lamp"]


def test_the_shelf_mixes_kinds_of_things_best_rated_first(
    client: TestClient, db_session: Session
) -> None:
    stock(db_session, *[lights(f"LAMP{n}") for n in range(6)], saree("SAREE1"), saree("SAREE2"))
    favourite = db_session.scalar(select(Product).where(Product.slug == "product-lamp4"))
    assert favourite is not None
    favourite.rating_count, favourite.rating_sum = 10, 48
    db_session.flush()

    shown = slugs(picks(client, limit=4))
    assert shown[0] == "product-lamp4"
    assert [s.rstrip("0123456789") for s in shown] == [
        "product-lamp",
        "product-saree",
        "product-lamp",
        "product-saree",
    ]


def test_a_date_long_gone_leaves_the_shelf_empty(client: TestClient, db_session: Session) -> None:
    stock(db_session, lights("LAMP"))
    assert picks(client, by="0001-01-01")["items"] == []


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"theme": "classic"},
        {"theme": "halloween"},
        {"theme": "tihar", "by": "soon"},
        {"theme": "tihar", "limit": 0},
        {"theme": "tihar", "limit": 13},
    ],
)
def test_the_shelf_refuses_what_it_cannot_answer(
    client: TestClient, params: dict[str, Any]
) -> None:
    assert client.get(PICKS, params=params).status_code == 422


def test_the_shelf_refuses_a_district_outside_nepal(client: TestClient) -> None:
    response = client.get(PICKS, params={"theme": "tihar", "district": "Atlantis"})
    assert (response.status_code, response.json()["code"]) == (400, "unknown_district")
