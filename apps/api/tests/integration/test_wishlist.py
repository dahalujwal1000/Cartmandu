# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Wishlist and its price-drop and back-in-stock alerts (M6)."""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.catalog.models import Offer, PriceHistory, Product, SaleEvent, SaleOffer
from app.modules.notifications.models import Notification
from app.modules.users.models import User
from app.modules.wishlist import service
from app.modules.wishlist.models import WishlistItem
from tests.factories.users import csrf_headers
from tests.integration.test_reviews import as_user, named, shop  # noqa: F401

API = "/api/v1"
KETTLE = "product-k1"


def save(c: TestClient, slug: str = KETTLE) -> Any:
    return c.put(f"{API}/wishlist/{slug}", headers=csrf_headers(c))


def reprice(session: Session, offer_id: uuid.UUID, price: int, *, at: datetime) -> None:
    session.execute(update(Offer).where(Offer.id == offer_id).values(price_paisa=price))
    session.add(PriceHistory(offer_id=offer_id, price_paisa=price, recorded_at=at))
    session.commit()


def put_on_sale(session: Session, offer_id: uuid.UUID, price: int, *, admin: User) -> None:
    now = datetime.now(UTC)
    event = SaleEvent(
        slug="test-sale",
        name_en="Test sale",
        starts_at=now - timedelta(hours=1),
        ends_at=now + timedelta(hours=1),
        created_by=admin.id,
    )
    session.add(event)
    session.flush()
    session.add(SaleOffer(event_id=event.id, offer_id=offer_id, sale_price_paisa=price, unit_cap=5))
    session.commit()


def backdate_history(session: Session, offer_id: uuid.UUID, days: int) -> None:
    session.execute(
        update(PriceHistory)
        .where(PriceHistory.offer_id == offer_id)
        .values(recorded_at=datetime.now(UTC) - timedelta(days=days))
    )
    session.commit()


def alerts(session: Session, user: User) -> list[str]:
    return list(
        session.scalars(
            select(Notification.kind)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at)
        )
    )


def note_fee(session: Session, shop: dict[str, Any]) -> int:
    return int(
        session.scalar(select(Offer.delivery_fee_paisa).where(Offer.id == shop["kettle"])) or 0
    )


def run(session: Session) -> service.AlertRun:
    return service.check_alerts(session, now=datetime.now(UTC))


class TestWishlist:
    def test_save_list_and_remove(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        c = as_user(named(db_session, "Maya Gurung"))
        assert save(c).status_code == 200
        body = save(c).json()  # saving twice is a no-op
        assert [i["product"]["slug"] for i in body["items"]] == [KETTLE]
        assert (
            body["items"][0]["price_at_add_paisa"]
            == body["items"][0]["product"]["best_price_paisa"]
        )
        assert c.get(f"{API}/wishlist").json()["limit"] == 200
        off = c.patch(
            f"{API}/wishlist/{KETTLE}", json={"wants_stock_alert": False}, headers=csrf_headers(c)
        )
        assert off.json()["items"][0]["wants_stock_alert"] is False
        gone = c.delete(f"{API}/wishlist/{KETTLE}", headers=csrf_headers(c))
        assert gone.json()["items"] == []

    def test_unknown_products_and_non_buyers(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        c = as_user(named(db_session, "Maya Gurung"))
        assert save(c, "no-such-product").status_code == 404
        seller = as_user(shop["SA"])
        assert save(seller).status_code == 403

    def test_the_list_is_capped(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        monkeypatch: Any,
    ) -> None:
        monkeypatch.setattr(service, "MAX_ITEMS", 1)
        c = as_user(named(db_session, "Maya Gurung"))
        assert save(c).status_code == 200
        assert save(c, "product-s1").json()["code"] == "wishlist_full"
        assert save(c).status_code == 200  # already saved: still fine


class TestAlerts:
    def test_one_alert_per_drop(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        backdate_history(db_session, shop["kettle"], 10)
        buyer = named(db_session, "Maya Gurung")
        save(as_user(buyer))
        reprice(db_session, shop["kettle"], 196_000, at=datetime.now(UTC))  # 2% off: too small
        assert run(db_session).price_drops == 0
        reprice(db_session, shop["kettle"], 180_000, at=datetime.now(UTC))
        assert run(db_session).price_drops == 1
        assert run(db_session).price_drops == 0  # the same drop again: nothing new
        assert alerts(db_session, buyer) == ["buyer.price_drop"]
        note = as_user(buyer).get(f"{API}/notifications").json()["items"][0]
        assert (note["product_slug"], note["product_name"]) == (KETTLE, "Kettle")
        assert note["price_paisa"] == 180_000 + note_fee(db_session, shop)

    def test_a_running_sale_is_a_price_drop(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        backdate_history(db_session, shop["kettle"], 10)
        buyer = named(db_session, "Maya Gurung")
        save(as_user(buyer))

        put_on_sale(db_session, shop["kettle"], 180_000, admin=buyer)

        assert run(db_session).price_drops == 1
        assert run(db_session).price_drops == 0  # told once
        note = as_user(buyer).get(f"{API}/notifications").json()["items"][0]
        assert note["price_paisa"] == 180_000 + note_fee(db_session, shop)

    def test_a_drop_that_undoes_a_recent_rise_is_not_a_discount(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        backdate_history(db_session, shop["kettle"], 10)
        reprice(db_session, shop["kettle"], 260_000, at=datetime.now(UTC) - timedelta(days=3))
        buyer = named(db_session, "Maya Gurung")
        save(as_user(buyer))  # saved while the price was raised
        reprice(db_session, shop["kettle"], 200_000, at=datetime.now(UTC))
        assert run(db_session).price_drops == 0
        assert alerts(db_session, buyer) == []

    def test_back_in_stock_alerts_once(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        save(as_user(buyer))
        stock = update(Offer).where(Offer.id == shop["kettle"])
        db_session.execute(stock.values(stock=0))
        db_session.commit()
        assert run(db_session).back_in_stock == 0
        db_session.execute(stock.values(stock=5))
        db_session.commit()
        assert run(db_session).back_in_stock == 1
        assert run(db_session).back_in_stock == 0
        assert alerts(db_session, buyer) == ["buyer.back_in_stock"]

    def test_no_stock_alert_when_turned_off(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        c = as_user(buyer)
        save(c)
        c.patch(
            f"{API}/wishlist/{KETTLE}", json={"wants_stock_alert": False}, headers=csrf_headers(c)
        )
        stock = update(Offer).where(Offer.id == shop["kettle"])
        db_session.execute(stock.values(stock=0))
        db_session.commit()
        run(db_session)
        db_session.execute(stock.values(stock=5))
        db_session.commit()
        assert run(db_session).back_in_stock == 0

    def test_deleted_products_leave_the_wishlist(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        c = as_user(buyer)
        save(c)
        db_session.execute(
            update(Product).where(Product.slug == KETTLE).values(deleted_at=datetime.now(UTC))
        )
        db_session.commit()
        assert c.get(f"{API}/wishlist").json()["items"] == []
        assert run(db_session).removed == 1
        assert db_session.scalar(select(WishlistItem.id)) is None

    def test_account_export_lists_the_wishlist(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        c = as_user(named(db_session, "Maya Gurung"))
        save(c)
        assert [w["product"] for w in c.get(f"{API}/auth/me/export").json()["wishlist"]] == [KETTLE]
