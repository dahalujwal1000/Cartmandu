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
from app.modules.festival.router import read_limiter
from app.modules.festival.shelves import SHELVES, people_for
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
GIFTS = f"{API}/festival/gifts"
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


def test_the_shelf_can_fill_two_rows_of_six_and_the_banner(
    client: TestClient, db_session: Session
) -> None:
    stock(db_session, *[lights(f"LAMP{n}") for n in range(21)])
    assert len(picks(client, limit=20)["items"]) == 20


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"theme": "classic"},
        {"theme": "halloween"},
        {"theme": "tihar", "by": "soon"},
        {"theme": "tihar", "limit": 0},
        {"theme": "tihar", "limit": 21},
    ],
)
def test_the_shelf_refuses_what_it_cannot_answer(
    client: TestClient, params: dict[str, Any]
) -> None:
    assert client.get(PICKS, params=params).status_code == 422


def test_the_shelf_refuses_a_district_outside_nepal(client: TestClient) -> None:
    response = client.get(PICKS, params={"theme": "tihar", "district": "Atlantis"})
    assert (response.status_code, response.json()["code"]) == (400, "unknown_district")


# --- The gift page (ADR 0048) ---------------------------------------------------------------------


def thing(ref: str, category: str, subcategory: str, name: str, rupees: int = 1500) -> Any:
    return product(
        ref,
        offers=[offer("S1", rupees * 100, fee=10_000)],
        category=category,
        subcategory=subcategory,
        name=name,
    )


def gifts(client: TestClient, theme: str = "christmas", **params: Any) -> Any:
    response = client.get(GIFTS, params={"theme": theme, **params})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def gift_shop(db_session: Session) -> None:
    """Something for everyone. Delivery adds Rs. 100 to each price."""
    stock(
        db_session,
        thing("TEDDY", "Babies Toys", "Toys", "Soft Teddy Bear", 350),
        thing("SAREE", "Womens Fashion", "Ethnic Wear", "Silk Saree", 4000),
        thing("SHIRT", "Mens Fashion", "Clothing", "Checked Flannel Shirt", 1400),
        thing("CANDLE", "Home Lifestyle", "Lighting Decor", "Jar Candles", 300),
        thing("HERS", "Watches Bags Jewellery", "Watches", "Women Rose Gold Watch", 1800),
        thing("HIS", "Watches Bags Jewellery", "Watches", "Men's Steel Watch", 9000),
        thing("TOPI", "Nepali Handicrafts", "Traditional Wear", "Palpali Dhaka Topi", 700),
        thing("DRILL", "Home Lifestyle", "Tools Hardware", "Claw Hammer", 900),
    )


def names(body: Any) -> set[str]:
    return {slug.removeprefix("product-") for slug in slugs(body)}


@pytest.mark.parametrize(
    ("who", "expected"),
    [
        ("her", {"saree", "hers"}),
        ("him", {"shirt", "his", "topi"}),
        ("kids", {"teddy"}),
        ("home", {"candle"}),
    ],
)
def test_gifts_for_one_person_suit_that_person(
    client: TestClient, gift_shop: None, who: str, expected: set[str]
) -> None:
    body = gifts(client, who=who)
    assert names(body) == expected
    assert body["total"] == len(expected)


def test_gifts_without_a_person_are_all_of_them_the_festivals_own_first(
    client: TestClient, gift_shop: None
) -> None:
    body = gifts(client)
    assert names(body) == {"teddy", "saree", "shirt", "candle", "hers", "his", "topi"}
    # Christmas begins with toys, lights and watches; sarees and shirts are gifts of any time.
    assert set(slugs(body)[:3]) <= {
        "product-teddy",
        "product-candle",
        "product-hers",
        "product-his",
    }
    assert "product-drill" not in slugs(body)


def test_a_budget_counts_the_price_on_the_card(client: TestClient, gift_shop: None) -> None:
    prices = {
        i["product"]["slug"]: i["product"]["best_price_paisa"] for i in gifts(client)["items"]
    }
    teddy = prices["product-teddy"]
    assert "teddy" in names(gifts(client, max_price=teddy))
    assert "teddy" not in names(gifts(client, max_price=teddy - 1))


def test_a_sale_price_brings_a_gift_into_a_budget(
    client: TestClient,
    gift_shop: None,
    db_session: Session,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
) -> None:
    saree_offer = db_session.scalars(select(Offer).where(Offer.price_paisa == 400_000)).one()
    now = datetime.now(UTC)
    event = create_event(admin, now - timedelta(hours=1), now + timedelta(hours=5))
    joined = opt_in(as_seller(saree_offer.id), event["id"], saree_offer.id, 180_000)
    assert joined.status_code == 201, joined.text
    assert "saree" in names(gifts(client, max_price=200_000))


def test_only_people_and_budgets_with_gifts_are_offered(
    client: TestClient, gift_shop: None
) -> None:
    everything = gifts(client)
    assert everything["people"] == ["her", "him", "kids", "home"]
    assert everything["budgets"] == [50_000, 100_000, 200_000]
    for who in everything["people"]:
        for budget in gifts(client, who=who)["budgets"]:
            assert gifts(client, who=who, max_price=budget)["total"] > 0
    for budget in everything["budgets"]:
        for who in gifts(client, max_price=budget)["people"]:
            assert gifts(client, who=who, max_price=budget)["total"] > 0
    assert gifts(client, max_price=50_000)["people"] == ["kids", "home"]
    assert gifts(client, who="her")["budgets"] == [200_000]


def test_gifts_say_until_when_to_order_and_when_they_should_arrive(
    client: TestClient, db_session: Session
) -> None:
    slow = replace(offer("S1", 100_000), delivery_days_max=7)
    stock(db_session, lights("QUICK"), lights("SLOW", slow))
    in_time = gifts(client, by=in_days(6))
    assert slugs(in_time) == ["product-quick"]
    assert in_time["items"][0]["order_by"] == str(in_days(3))
    assert in_time["items"][0]["arrives"] == str(in_days(3))
    # On the day itself nothing can: every gift, with the day it should be there.
    late = {i["product"]["slug"]: i for i in gifts(client)["items"]}
    assert late["product-slow"]["order_by"] is None
    assert late["product-slow"]["arrives"] == str(in_days(7))
    assert {i["arrives"] for i in gifts(client, district="Gorkha")["items"]} == {
        str(in_days(5)),
        str(in_days(9)),
    }


def test_gifts_come_in_pages_without_repeats(client: TestClient, db_session: Session) -> None:
    stock(db_session, *[lights(f"LAMP{n}") for n in range(7)], *[saree(f"S{n}") for n in range(4)])
    pages = [gifts(client, limit=5, offset=start) for start in (0, 5, 10, 15)]
    assert [len(page["items"]) for page in pages] == [5, 5, 1, 0]
    assert {page["total"] for page in pages} == {11}
    shown = [slug for page in pages for slug in slugs(page)]
    assert len(set(shown)) == 11


def test_a_shop_without_gifts_answers_with_an_empty_page(client: TestClient) -> None:
    body = gifts(client, who="kids", by=in_days(5))
    assert (body["items"], body["total"]) == ([], 0)
    assert (body["people"], body["budgets"], body["district"]) == ([], [], "Kathmandu")


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"theme": "classic"},
        {"theme": "tihar", "who": "dog"},
        {"theme": "tihar", "max_price": 0},
        {"theme": "tihar", "offset": -1},
        {"theme": "tihar", "limit": 25},
        {"theme": "tihar", "by": "soon"},
    ],
)
def test_the_gift_page_refuses_what_it_cannot_answer(
    client: TestClient, params: dict[str, Any]
) -> None:
    assert client.get(GIFTS, params=params).status_code == 422


def test_the_gift_page_refuses_a_district_outside_nepal(client: TestClient) -> None:
    response = client.get(GIFTS, params={"theme": "tihar", "district": "Atlantis"})
    assert (response.status_code, response.json()["code"]) == (400, "unknown_district")


def test_every_kind_on_a_festivals_shelf_is_for_somebody() -> None:
    nobody = [kind for shelf in SHELVES.values() for kind in shelf if not people_for(kind)]
    assert nobody == []


def test_gifts_are_rate_limited(client: TestClient) -> None:
    statuses = [client.get(GIFTS, params={"theme": "tihar", "who": "x"}).status_code]
    for _ in range(read_limiter.limit + 1):
        statuses.append(client.get(GIFTS, params={"theme": "tihar"}).status_code)
        if statuses[-1] == 429:
            break
    assert statuses[-1] == 429
