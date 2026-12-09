"""Notifications (R22, ADR 0016): who is told about each order change, the stub sender that
runs only after commit, and the in-app list (own notifications only)."""

import logging
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.escrow import machine
from app.modules.escrow import service as escrow
from app.modules.escrow.models import OrderStatus, PaymentMethod
from app.modules.notifications import service as notifications
from app.modules.notifications.models import Channel, Notification
from app.modules.users.models import User
from tests.factories.users import csrf_headers, login, make_user
from tests.integration.test_escrow import TOTAL, World, move, place, rider_facts, world

__all__ = ["world"]  # fixture used below

API = "/api/v1"
S = OrderStatus


def kinds(session: Session, user_id: uuid.UUID | None) -> list[str]:
    session.expire_all()
    return list(
        session.scalars(
            select(Notification.kind)
            .where(Notification.user_id == user_id)
            .order_by(Notification.created_at)
        )
    )


def ship(w: World, order_id: uuid.UUID) -> None:
    order = w.session.get(escrow.Order, order_id)
    move(w, order, S.SHIPPED, w.seller, **rider_facts(w))  # type: ignore[arg-type]


class TestWhoIsTold:
    def test_every_rule_names_a_real_transition(self) -> None:
        ids = {t.id for t in machine.TRANSITIONS}
        assert set(notifications.BUYER) <= ids and set(notifications.SELLER) <= ids
        assert "T1" not in notifications.BUYER and "T1" not in notifications.SELLER

    def test_cod_order_tells_buyer_and_seller(self, world: World) -> None:
        place(world, PaymentMethod.COD)
        assert kinds(world.session, world.buyer.user_id) == ["buyer.order_confirmed"]
        assert kinds(world.session, world.seller.user_id) == ["seller.new_order"]

    def test_seller_hears_of_prepaid_orders_only_once_paid(self, world: World) -> None:
        order = place(world, PaymentMethod.ESEWA)
        assert kinds(world.session, world.seller.user_id) == []
        move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=TOTAL)
        assert kinds(world.session, world.buyer.user_id) == ["buyer.payment_received"]
        assert kinds(world.session, world.seller.user_id) == ["seller.new_order"]

    def test_nobody_is_told_about_their_own_action(self, world: World) -> None:
        order = place(world, PaymentMethod.COD)
        ship(world, order.id)
        assert kinds(world.session, world.buyer.user_id)[-1] == "buyer.order_shipped"
        assert kinds(world.session, world.seller.user_id) == ["seller.new_order"]

    def test_buyer_cancelling_tells_only_the_seller(self, world: World) -> None:
        order = place(world, PaymentMethod.COD)
        move(world, order, S.CANCELLED, world.buyer)
        assert kinds(world.session, world.buyer.user_id) == ["buyer.order_confirmed"]
        assert kinds(world.session, world.seller.user_id)[-1] == "seller.order_cancelled"

    def test_delivery_tells_both(self, world: World) -> None:
        order = place(world, PaymentMethod.COD)
        ship(world, order.id)
        move(world, order, S.DELIVERED_AWAITING_OTP, world.rider, **rider_facts(world))
        move(
            world,
            order,
            S.COMPLETED,
            world.rider,
            otp_verified=True,
            cod_cash_collected=True,
            **rider_facts(world),
        )
        assert kinds(world.session, world.buyer.user_id)[-1] == "buyer.order_delivered"
        assert kinds(world.session, world.seller.user_id)[-1] == "seller.order_delivered"
        assert kinds(world.session, world.rider.user_id) == []

    def test_payload_has_the_order_number_and_no_contact_details(self, world: World) -> None:
        order = place(world, PaymentMethod.COD)
        note = world.session.scalars(
            select(Notification).where(Notification.user_id == world.buyer.user_id)
        ).one()
        assert note.order_id == order.id
        assert note.payload == {"number": order.number, "audience": "buyer"}
        assert note.channel is Channel.EMAIL_STUB

    def test_phone_only_users_get_the_sms_stub(self, world: World) -> None:
        buyer = world.session.get(User, world.buyer.user_id)
        assert buyer is not None
        buyer.email, buyer.phone = None, "9800000055"
        world.session.commit()
        place(world, PaymentMethod.COD)
        note = world.session.scalars(
            select(Notification).where(Notification.user_id == buyer.id)
        ).one()
        assert note.channel is Channel.SMS_STUB


class TestStubSender:
    def test_sent_after_commit_and_never_for_a_rolled_back_change(
        self, world: World, caplog: pytest.LogCaptureFixture
    ) -> None:
        caplog.set_level(logging.INFO, logger="app.notifications")
        order = place(world, PaymentMethod.COD)
        sent = [r.getMessage() for r in caplog.records]
        assert any(f"seller.new_order for order {order.number} by email" in m for m in sent)

        caplog.clear()
        escrow.transition(
            world.session,
            order.id,
            S.SHIPPED,
            actor=world.seller,
            idempotency_key=f"k-{uuid.uuid4()}",
            facts=escrow.Facts(**rider_facts(world)),  # type: ignore[arg-type]
            commit=False,
        )
        world.session.rollback()
        assert caplog.records == []
        assert "buyer.order_shipped" not in kinds(world.session, world.buyer.user_id)

    def test_contact_is_masked_outside_development(
        self, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
    ) -> None:
        caplog.set_level(logging.INFO, logger="app.notifications")
        monkeypatch.setenv("APP_ENV", "production")
        monkeypatch.setenv("COOKIE_SECURE", "true")
        get_settings.cache_clear()
        try:
            notifications.sender.send(
                "buyer.order_shipped", "CM-1", Channel.EMAIL_STUB, "sita@x.np"
            )
            notifications.sender.send("buyer.order_shipped", "CM-1", Channel.SMS_STUB, "9800000055")
        finally:
            monkeypatch.undo()
            get_settings.cache_clear()
        text = caplog.text
        assert "sita@x.np" not in text and "s***@x.np" in text
        assert "9800000055" not in text and "98*****055" in text

    def test_a_failing_sender_does_not_break_the_order(
        self, world: World, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def boom(*_: object) -> None:
            raise RuntimeError("mail server down")

        monkeypatch.setattr(notifications.sender, "send", boom)
        order = place(world, PaymentMethod.COD)
        assert order.status is S.COD_PENDING
        assert kinds(world.session, world.buyer.user_id) == ["buyer.order_confirmed"]


class TestInAppList:
    def test_list_unread_and_mark_read(
        self, client: TestClient, db_session: Session, world: World
    ) -> None:
        first = place(world, PaymentMethod.COD)
        place(world, PaymentMethod.COD)
        buyer = db_session.get(User, world.buyer.user_id)
        assert buyer is not None
        login(client, buyer)

        page = client.get(f"{API}/notifications").json()
        assert page["total"] == 2 and page["unread"] == 2 and page["next_offset"] is None
        newest = page["items"][0]
        assert newest["kind"] == "buyer.order_confirmed" and newest["audience"] == "buyer"
        assert newest["read"] is False
        oldest = page["items"][1]
        assert oldest["order_id"] == str(first.id) and oldest["order_number"] == first.number

        r = client.post(f"{API}/notifications/{newest['id']}/read", headers=csrf_headers(client))
        assert r.status_code == 204
        assert client.get(f"{API}/notifications/unread").json() == {"unread": 1}

        r = client.post(f"{API}/notifications/read", headers=csrf_headers(client))
        assert r.status_code == 204
        assert client.get(f"{API}/notifications/unread").json() == {"unread": 0}

    def test_only_your_own(self, client: TestClient, db_session: Session, world: World) -> None:
        place(world, PaymentMethod.COD)
        theirs = db_session.scalars(
            select(Notification).where(Notification.user_id == world.buyer.user_id)
        ).one()
        login(client, make_user(db_session))

        assert client.get(f"{API}/notifications").json()["total"] == 0
        r = client.post(f"{API}/notifications/{theirs.id}/read", headers=csrf_headers(client))
        assert r.status_code == 404 and r.json()["code"] == "notification_not_found"
        db_session.refresh(theirs)
        assert theirs.read_at is None

    def test_sign_in_and_csrf_required(self, client: TestClient, db_session: Session) -> None:
        assert client.get(f"{API}/notifications").status_code == 401
        login(client, make_user(db_session))
        assert client.post(f"{API}/notifications/read").status_code == 403

    def test_pages(self, client: TestClient, db_session: Session, world: World) -> None:
        for _ in range(notifications.PAGE_SIZE + 1):
            place(world, PaymentMethod.COD)
        seller = db_session.get(User, world.seller.user_id)
        assert seller is not None
        login(client, seller, "test-password-123")  # catalogue demo password
        first = client.get(f"{API}/notifications").json()
        assert len(first["items"]) == notifications.PAGE_SIZE
        assert first["next_offset"] == notifications.PAGE_SIZE
        rest = client.get(f"{API}/notifications", params={"offset": first["next_offset"]}).json()
        assert len(rest["items"]) == 1 and rest["next_offset"] is None
        assert all(i["audience"] == "seller" for i in first["items"] + rest["items"])
