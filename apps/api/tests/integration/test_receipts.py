# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Receipts and packing slips (M8)."""

from collections.abc import Callable
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.modules.escrow.models import Checkout, Order, OrderStatus
from app.modules.orders.service import vat_included
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import make_user
from tests.integration.test_reviews import as_user, buy, named, shop  # noqa: F401

API = "/api/v1"
ADDRESS = {
    "recipient_name": "Maya Gurung",
    "phone": "9800000011",
    "province": "Bagmati",
    "district": "Lalitpur",
    "municipality": "Lalitpur Metropolitan City",
    "ward": 5,
    "tole": "Pulchowk",
    "landmark": "Opposite the engineering campus gate",
    "quality_flags": [],
}


def order_for(session: Session, shop: dict[str, Any], buyer: User, **kw: Any) -> Order:
    order = buy(session, shop, buyer, **kw)
    session.execute(
        update(Checkout).where(Checkout.id == order.checkout_id).values(address_snapshot=ADDRESS)
    )
    session.commit()
    return order


@pytest.mark.parametrize(
    ("total", "vat"),
    [
        (113, 13),  # exact
        (100, 12),  # 11.50... -> 12 (half up)
        (226_000, 26_000),
        (1, 0),  # 0.115 -> 0
        (4, 0),  # 0.46 -> 0
        (5, 1),  # 0.575 -> 1
    ],
)
def test_vat_rounds_half_up_to_the_paisa(total: int, vat: int) -> None:
    assert vat_included(total) == vat


def test_vat_matches_decimal_half_up_across_paisa_boundaries() -> None:
    # 13t/113 never lands exactly on half a paisa (26t is even, 113 odd), so every total is
    # checked against Decimal rounding instead, through several thousand boundaries.
    for total in range(0, 50_000):
        expected = (Decimal(total) * 13 / 113).quantize(Decimal(1), rounding=ROUND_HALF_UP)
        assert vat_included(total) == int(expected), total


class TestReceipt:
    def test_a_vat_registered_seller_shows_vat_included(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        shop["SA"].seller_profile.vat_registered = True
        buyer = named(db_session, "Maya Gurung")
        order = order_for(db_session, shop, buyer)
        r = as_user(buyer).get(f"{API}/orders/{order.id}/receipt")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["number"] == order.number
        assert body["seller_vat_registered"] is True
        assert body["seller_pan"] == shop["SA"].seller_profile.pan_vat_number
        assert body["total_paisa"] == 200_000
        assert body["vat_included_paisa"] == 23_009  # 200000 x 13 / 113 = 23008.85
        assert body["deliver_to"] == "Lalitpur Metropolitan City, Lalitpur"
        assert body["pickup_point"] is None
        assert "phone" not in body

    def test_other_sellers_show_no_vat(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        order = order_for(db_session, shop, buyer)
        body = as_user(buyer).get(f"{API}/orders/{order.id}/receipt").json()
        assert body["seller_vat_registered"] is False
        assert body["vat_included_paisa"] is None

    def test_another_buyer_gets_404(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        order = order_for(db_session, shop, named(db_session, "Maya Gurung"))
        other = as_user(named(db_session, "Hari Thapa"))
        assert other.get(f"{API}/orders/{order.id}/receipt").status_code == 404


class TestPackingSlip:
    def test_cod_order_shows_address_and_cash_to_collect(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        order = order_for(
            db_session, shop, named(db_session, "Maya"), status=OrderStatus.COD_PENDING
        )
        r = as_user(shop["SA"]).get(f"{API}/seller/orders/{order.id}/slip")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["address"]["landmark"] == ADDRESS["landmark"]
        assert body["address"]["ward"] == 5 and body["address"]["phone"] == "9800000011"
        assert body["cod_to_collect_paisa"] == 200_000
        assert [i["quantity"] for i in body["items"]] == [1]

    def test_nothing_to_collect_once_delivered(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        order = order_for(db_session, shop, named(db_session, "Maya"))  # COMPLETED
        body = as_user(shop["SA"]).get(f"{API}/seller/orders/{order.id}/slip").json()
        assert body["cod_to_collect_paisa"] == 0

    def test_other_sellers_and_buyers_cannot_see_it(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = named(db_session, "Maya")
        order = order_for(db_session, shop, buyer)
        other = as_user(make_user(db_session, UserRole.SELLER))
        assert other.get(f"{API}/seller/orders/{order.id}/slip").status_code == 404
        assert as_user(buyer).get(f"{API}/seller/orders/{order.id}/slip").status_code == 403
