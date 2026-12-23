"""Deals backed by price history (Nepal roadmap N8): at least 10% below the 30-day median."""

import dataclasses
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from tests.factories.catalog import offer, product, seller

API = "/api/v1"


def shop(session: Session, *products: Any) -> None:
    import_catalogue(
        session, [seller("SA"), seller("SB")], list(products), demo_password="test-password-123"
    )


def deals(client: TestClient, **params: Any) -> list[dict[str, Any]]:
    r = client.get(f"{API}/deals", params=params)
    assert r.status_code == 200, r.text
    return list(r.json()["items"])


def names(client: TestClient) -> list[str]:
    return [d["product"]["name_en"] for d in deals(client)]


def test_ten_percent_below_the_usual_price_is_a_deal_and_nine_is_not(
    client: TestClient, db_session: Session
) -> None:
    shop(
        db_session,
        product(
            "P1",
            name="Ten Off",
            offers=[offer("SA", 90_000, history=[(40, 100_000), (2, 90_000)])],
        ),
        product(
            "P2",
            name="Nine Off",
            offers=[offer("SA", 91_000, history=[(40, 100_000), (2, 91_000)])],
        ),
    )

    [deal] = deals(client)

    assert deal["product"]["name_en"] == "Ten Off"
    assert (deal["price_paisa"], deal["usual_price_paisa"], deal["drop_percent"]) == (
        90_000,
        100_000,
        10,
    )
    assert deal["seller_name"] == "Test Pasal SA"


def test_an_offer_with_under_a_week_of_history_is_not_a_deal(
    client: TestClient, db_session: Session
) -> None:
    shop(
        db_session,
        product(
            "P1", name="New", offers=[offer("SA", 50_000, history=[(6, 100_000), (1, 50_000)])]
        ),
    )

    assert names(client) == []


def test_a_discount_from_the_mrp_alone_is_not_a_deal(
    client: TestClient, db_session: Session
) -> None:
    listed = product("P1", name="Big MRP", offers=[offer("SA", 100_000)])
    shop(db_session, dataclasses.replace(listed, mrp_paisa=300_000))

    assert names(client) == []


def test_out_of_stock_offers_are_not_deals(client: TestClient, db_session: Session) -> None:
    shop(
        db_session,
        product(
            "P1",
            name="Gone",
            offers=[offer("SA", 50_000, stock=0, history=[(40, 100_000), (2, 50_000)])],
        ),
    )

    assert names(client) == []


def test_the_biggest_drop_comes_first_and_a_product_appears_once(
    client: TestClient, db_session: Session
) -> None:
    shop(
        db_session,
        product(
            "P1",
            name="Ten Off",
            offers=[offer("SA", 90_000, history=[(40, 100_000), (2, 90_000)])],
        ),
        product(
            "P2",
            name="Thirty Off",
            offers=[
                offer("SA", 70_000, history=[(40, 100_000), (2, 70_000)]),
                offer("SB", 160_000, history=[(40, 200_000), (2, 160_000)]),  # 20% off
            ],
        ),
    )

    found = deals(client)

    assert [(d["product"]["name_en"], d["drop_percent"]) for d in found] == [
        ("Thirty Off", 30),
        ("Ten Off", 10),
    ]


def test_the_most_rupees_saved_come_first(client: TestClient, db_session: Session) -> None:
    shop(
        db_session,
        product(
            "P1",
            name="Half-price cup",
            offers=[offer("SA", 10_000, history=[(40, 20_000), (2, 10_000)])],  # saves Rs. 100
        ),
        product(
            "P2",
            name="Fridge",
            offers=[offer("SA", 4_000_000, history=[(40, 5_000_000), (2, 4_000_000)])],
        ),
    )

    assert names(client) == ["Fridge", "Half-price cup"]


def test_deals_page_through_with_a_cursor(client: TestClient, db_session: Session) -> None:
    shop(
        db_session,
        *[
            product(
                f"P{n}",
                name=f"Deal {n}",
                offers=[offer("SA", 100_000 - n * 1_000, history=[(40, 200_000), (2, 100_000)])],
            )
            for n in range(3)
        ],
    )

    first = client.get(f"{API}/deals", params={"limit": 2}).json()
    rest = client.get(f"{API}/deals", params={"limit": 2, "cursor": first["next_cursor"]}).json()

    assert len(first["items"]) == 2
    assert first["next_cursor"]
    assert len(rest["items"]) == 1
    assert rest["next_cursor"] is None
    assert deals(client, sort="price_desc", limit=1)[0]["price_paisa"] == 100_000
    assert deals(client, sort="price_asc", limit=1)[0]["price_paisa"] == 98_000


def test_deals_filter_by_category_and_its_subcategories(
    client: TestClient, db_session: Session
) -> None:
    drop = [(40, 100_000), (2, 80_000)]
    shop(
        db_session,
        product("P1", name="Shoe Deal", offers=[offer("SA", 80_000, history=drop)]),
        product(
            "P2",
            name="Kettle Deal",
            category="Kitchen",
            subcategory="Kettles",
            offers=[offer("SA", 80_000, history=drop)],
        ),
    )

    def named(**params: Any) -> list[str]:
        return [d["product"]["name_en"] for d in deals(client, **params)]

    assert named(category="kitchen") == ["Kettle Deal"]
    assert named(category="mens-fashion-footwear") == ["Shoe Deal"]
    assert client.get(f"{API}/deals", params={"category": "nope"}).status_code == 404


def test_a_drop_of_five_to_nine_percent_is_listed_apart(
    client: TestClient, db_session: Session
) -> None:
    prices = {"Ten Off": 90_000, "Nine Off": 91_000, "Five Off": 95_000, "Four Off": 96_000}
    shop(
        db_session,
        *(
            product(
                name.replace(" ", ""),
                name=name,
                offers=[offer("SA", price, history=[(40, 100_000), (2, price)])],
            )
            for name, price in prices.items()
        ),
    )

    small = deals(client, drop="small")

    assert [(d["product"]["name_en"], d["drop_percent"]) for d in small] == [
        ("Nine Off", 9),
        ("Five Off", 5),
    ]
    assert names(client) == ["Ten Off"]


def test_a_product_with_a_deal_is_not_a_smaller_drop_too(
    client: TestClient, db_session: Session
) -> None:
    shop(
        db_session,
        product(
            "P1",
            name="Two sellers",
            offers=[
                offer("SA", 80_000, history=[(40, 100_000), (2, 80_000)]),
                offer("SB", 94_000, history=[(40, 100_000), (2, 94_000)]),
            ],
        ),
    )

    assert names(client) == ["Two sellers"]
    assert deals(client, drop="small") == []


def test_a_price_that_dropped_more_than_a_month_ago_is_the_usual_price_now(
    client: TestClient, db_session: Session
) -> None:
    shop(
        db_session,
        product(
            "P1", name="Old", offers=[offer("SA", 50_000, history=[(60, 100_000), (31, 50_000)])]
        ),
    )

    assert names(client) == []


DROPPED = [(40, 100_000), (2, 90_000)]  # Rs. 1,000 until two days ago, now Rs. 900


def test_a_drop_is_no_deal_while_another_seller_is_cheaper(
    client: TestClient, db_session: Session
) -> None:
    dearer = offer("SA", 90_000, history=DROPPED)
    shop(
        db_session,
        product("P1", name="Cheaper next door", offers=[dearer, offer("SB", 89_000)]),
        product("P2", name="Same price", offers=[dearer, offer("SB", 90_000)]),
        product("P3", name="Sold out next door", offers=[dearer, offer("SB", 80_000, stock=0)]),
    )

    assert sorted(names(client)) == ["Same price", "Sold out next door"]


def test_what_the_buyer_pays_with_delivery_decides_who_is_cheaper(
    client: TestClient, db_session: Session
) -> None:
    dropped = offer("SA", 90_000, fee=5_000, history=DROPPED)
    shop(
        db_session,
        product(
            "P1", name="Dear delivery there", offers=[dropped, offer("SB", 80_000, fee=16_000)]
        ),
        product("P2", name="Free delivery there", offers=[dropped, offer("SB", 94_000)]),
    )

    [deal] = deals(client)

    assert deal["product"]["name_en"] == "Dear delivery there"
    assert (deal["price_paisa"], deal["delivery_fee_paisa"]) == (90_000, 5_000)
    assert deal["product"]["best_price_paisa"] == 95_000


def test_a_smaller_drop_of_the_cheapest_seller_replaces_the_dearer_bigger_one(
    client: TestClient, db_session: Session
) -> None:
    big = offer("SA", 140_000, history=[(40, 200_000), (2, 140_000)])  # 30% off, still dearer
    shop(
        db_session, product("P1", name="Kettle", offers=[big, offer("SB", 90_000, history=DROPPED)])
    )

    [deal] = deals(client)

    assert (deal["seller_name"], deal["drop_percent"]) == ("Test Pasal SB", 10)


def test_deals_sort_by_the_price_with_delivery(client: TestClient, db_session: Session) -> None:
    near = offer("SA", 90_000, fee=1_000, history=DROPPED)
    far = offer("SA", 88_000, fee=9_000, history=[(40, 100_000), (2, 88_000)])
    shop(
        db_session,
        product("P1", name="Near", offers=[near]),
        product("P2", name="Far", offers=[far]),
    )

    found = [d["product"]["name_en"] for d in deals(client, sort="price_asc")]

    assert found == ["Near", "Far"]
