# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Seller analytics (Nepal roadmap N16): views, add-to-carts, orders, conversion and returns per
product over the last 7 or 30 days."""

from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.modules.analytics.models import ProductViewDay
from app.modules.analytics.service import KATHMANDU
from app.modules.escrow.models import Order, OrderStatus
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, buy, named, shop  # noqa: F401

API = "/api/v1"


def view(c: TestClient, slug: str = "product-k1") -> int:
    return c.post(f"{API}/products/{slug}/viewed").status_code


def add(c: TestClient, offer: Any) -> None:
    r = c.post(
        f"{API}/cart/items", json={"offer_id": str(offer), "quantity": 1}, headers=csrf_headers(c)
    )
    assert r.status_code == 201, r.text


def rows(c: TestClient, days: int) -> dict[str, dict[str, Any]]:
    r = c.get(f"{API}/seller/analytics", params={"days": days})
    assert r.status_code == 200, r.text
    return {row["product_slug"]: row for row in r.json()["rows"]}


def test_views_carts_orders_and_returns_per_product(
    client: TestClient,
    db_session: Session,
    shop: dict[str, Any],
    as_user: Callable[[User], TestClient],
) -> None:
    for _ in range(4):
        assert view(client) == 204
    buyer_user = named(db_session, "Maya Gurung")
    add(as_user(buyer_user), shop["kettle"])
    buy(db_session, shop, buyer_user)
    returned = buy(db_session, shop, buyer_user, status=OrderStatus.RETURN_REQUESTED)
    assert returned.status is OrderStatus.RETURN_REQUESTED

    report = rows(as_user(shop["SA"]), 7)

    kettle = report["product-k1"]
    assert kettle["name"] == "Kettle"
    assert (kettle["views"], kettle["cart_adds"], kettle["orders"], kettle["units"]) == (
        4,
        1,
        2,
        2,
    )
    assert kettle["conversion"] == 0.5  # 2 orders from 4 views
    assert kettle["return_rate"] == 0.5
    socks = report["product-s1"]  # listed, but nothing happened yet: rates are not shown
    assert (socks["views"], socks["orders"], socks["conversion"], socks["return_rate"]) == (
        0,
        0,
        None,
        None,
    )


def test_the_window_is_7_or_30_days(
    client: TestClient,
    db_session: Session,
    shop: dict[str, Any],
    as_user: Callable[[User], TestClient],
) -> None:
    old = buy(db_session, shop, named(db_session, "Hari Thapa"))
    ten_days = datetime.now(UTC) - timedelta(days=10)
    db_session.execute(update(Order).where(Order.id == old.id).values(created_at=ten_days))
    view(client)
    row = db_session.query(ProductViewDay).one()
    row.day = ten_days.date()
    db_session.commit()
    seller = as_user(shop["SA"])

    assert rows(seller, 7)["product-k1"]["orders"] == 0
    assert rows(seller, 7)["product-k1"]["views"] == 0
    assert rows(seller, 30)["product-k1"]["orders"] == 1
    assert rows(seller, 30)["product-k1"]["views"] == 1
    assert seller.get(f"{API}/seller/analytics", params={"days": 9}).status_code == 422


def placed_at(session: Session, order: Order, day: date, clock: time) -> None:
    """Move an order to a Kathmandu day and time (setup only)."""
    moment = datetime.combine(day, clock, KATHMANDU)
    session.execute(update(Order).where(Order.id == order.id).values(created_at=moment))
    session.commit()


def test_daily_figures_cover_every_day_and_add_up_to_the_totals(
    client: TestClient,
    db_session: Session,
    shop: dict[str, Any],
    as_user: Callable[[User], TestClient],
) -> None:
    view(client)
    view(client)
    buyer_user = named(db_session, "Maya Gurung")
    add(as_user(buyer_user), shop["kettle"])
    buy(db_session, shop, buyer_user)
    buy(db_session, shop, buyer_user, item="socks")
    today = datetime.now(KATHMANDU).date()
    # 00:30 in Kathmandu is still the evening before in UTC.
    earlier = buy(db_session, shop, buyer_user)
    placed_at(db_session, earlier, today - timedelta(days=2), time(0, 30))

    report = as_user(shop["SA"]).get(f"{API}/seller/analytics", params={"days": 7}).json()

    daily = report["daily"]
    assert [d["day"] for d in daily] == [
        (today - timedelta(days=n)).isoformat() for n in range(6, -1, -1)
    ]
    assert daily[-1] == {
        "day": today.isoformat(),
        "views": 2,
        "cart_adds": 1,
        "orders": 2,
        "revenue_paisa": 400_000,
    }
    assert (daily[-3]["orders"], daily[-3]["revenue_paisa"]) == (1, 200_000)
    for key in ("views", "cart_adds", "orders", "revenue_paisa"):
        assert sum(d[key] for d in daily) == report["totals"][key]


def test_orders_and_views_count_the_same_days(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    first_day = datetime.now(KATHMANDU).date() - timedelta(days=6)
    order = buy(db_session, shop, named(db_session, "Hari Thapa"))
    seller = as_user(shop["SA"])

    placed_at(db_session, order, first_day - timedelta(days=1), time(23, 59))
    assert rows(seller, 7)["product-k1"]["orders"] == 0
    placed_at(db_session, order, first_day, time.min)
    assert rows(seller, 7)["product-k1"]["orders"] == 1


def test_another_sellers_numbers_are_not_mixed_in(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    buy(db_session, shop, named(db_session, "Maya Gurung"))
    other = as_user(make_user(db_session, UserRole.SELLER))

    report = other.get(f"{API}/seller/analytics", params={"days": 7}).json()
    assert report["rows"] == []
    assert sum(d["orders"] for d in report["daily"]) == 0
    assert other.get(f"{API}/seller/analytics").status_code == 200  # 7 days by default


def test_unknown_products_are_not_counted(client: TestClient) -> None:
    assert view(client, "no-such-product") == 404


def test_only_sellers_see_analytics(
    db_session: Session, as_user: Callable[[User], TestClient]
) -> None:
    buyer = as_user(make_user(db_session, UserRole.BUYER))

    assert buyer.get(f"{API}/seller/analytics").status_code == 403
