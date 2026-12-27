"""Order messages on the phone (ADR 0051): which phones hear what, and which no longer do.

Firebase is never called: a recorder stands in for it. How it is called is in unit/test_push.py.
"""

import hashlib
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import push
from app.modules.auth import service as auth
from app.modules.auth.models import AuthSession, PasswordReset
from app.modules.escrow import service as escrow
from app.modules.escrow.models import OrderStatus, PaymentMethod
from app.modules.notifications import service as notifications
from app.modules.users import service as users_service
from app.modules.users.models import User
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user
from tests.integration.test_app_session import app_login, bearer
from tests.integration.test_escrow import World, move, place, rider_facts, world

__all__ = ["world"]  # fixture used below

API = "/api/v1"
PHONE = "cX9-firebase-installation-id"
Sent = list[tuple[list[str], dict[str, str]]]


@pytest.fixture
def sent(monkeypatch: pytest.MonkeyPatch) -> Iterator[Sent]:
    """Everything handed over for sending, while the server has a key for Firebase."""
    out: Sent = []

    def record(phones: list[str], data: dict[str, str], gone: Callable[[str], None]) -> None:
        out.append((phones, data))

    monkeypatch.setattr(push, "enabled", lambda: True)
    monkeypatch.setattr(push, "send_later", record)
    yield out


def register(client: TestClient, tokens: dict[str, str], phone: str = PHONE) -> Any:
    return client.put(
        f"{API}/notifications/phone",
        json={"installation_id": phone},
        headers=bearer(tokens["access"]),
    )


@pytest.fixture
def buyer(world: World) -> User:
    user = world.session.get(User, world.buyer.user_id)
    assert user is not None
    return user


class TestPhones:
    def test_an_order_message_goes_to_the_buyers_phone(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        assert register(client, app_login(client, buyer.email)).status_code == 204

        order = place(world, PaymentMethod.COD)

        assert sent == [
            (
                [PHONE],
                {
                    "kind": "buyer.order_confirmed",
                    "number": order.number,
                    "order_id": str(order.id),
                },
            )
        ]

    def test_signing_out_ends_it(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        tokens = app_login(client, buyer.email)
        register(client, tokens)

        client.post(f"{API}/auth/logout", headers=bearer(tokens["access"]))
        place(world, PaymentMethod.COD)

        assert sent == []

    def test_a_new_password_elsewhere_ends_it(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        register(client, app_login(client, buyer.email))
        login(client, buyer)

        changed = client.post(
            f"{API}/auth/password/change",
            json={"current_password": DEFAULT_PASSWORD, "new_password": "lokta-paper-kettle-77"},
            headers=csrf_headers(client),
        )
        place(world, PaymentMethod.COD)

        assert changed.status_code < 300, changed.text
        assert sent == []

    def test_a_new_password_by_link_ends_it(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        register(client, app_login(client, buyer.email))
        token = "a-reset-token-only-for-this-test"
        world.session.add(
            PasswordReset(
                user_id=buyer.id,
                token_hash=hashlib.sha256(token.encode()).hexdigest(),
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
        world.session.commit()

        auth.reset_password(world.session, token, "lokta-paper-kettle-77")
        place(world, PaymentMethod.COD)

        assert sent == []

    def test_the_phone_belongs_to_the_last_one_who_signed_in(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        # The first one signed out without internet: the server still thinks they are there.
        register(client, app_login(client, buyer.email))
        other = make_user(world.session)

        assert register(client, app_login(client, other.email)).status_code == 204
        place(world, PaymentMethod.COD)

        assert sent == []
        assert auth.phones_of(world.session, other.id) == [PHONE]

    def test_firebase_can_give_the_phone_another_id(
        self, client: TestClient, buyer: User, world: World
    ) -> None:
        tokens = app_login(client, buyer.email)
        register(client, tokens)

        register(client, tokens, "another-id")

        assert auth.phones_of(world.session, buyer.id) == ["another-id"]

    def test_one_that_firebase_no_longer_knows_is_forgotten(
        self, client: TestClient, buyer: User, world: World
    ) -> None:
        register(client, app_login(client, buyer.email))

        auth.forget_phone(world.session, PHONE)

        assert auth.phones_of(world.session, buyer.id) == []
        assert world.session.scalars(select(AuthSession.revoked_at)).all() == [None]

    def test_guests_have_none_and_a_strange_id_is_refused(
        self, client: TestClient, db_session: Session
    ) -> None:
        body = {"installation_id": PHONE}
        assert client.put(f"{API}/notifications/phone", json=body).status_code == 401
        tokens = app_login(client, make_user(db_session).email)
        for strange in ("", "with space", "x" * 300, "../../messages"):
            assert register(client, tokens, strange).status_code == 422


class TestWhichMessages:
    @pytest.fixture(autouse=True)
    def _phone(self, client: TestClient, buyer: User) -> None:
        assert register(client, app_login(client, buyer.email)).status_code == 204

    def test_not_one_that_is_switched_off(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        users_service.set_muted_kinds(buyer, ["order_confirmed"])
        world.session.commit()

        order = place(world, PaymentMethod.COD)
        move(world, order, OrderStatus.SHIPPED, world.seller, **rider_facts(world))

        assert [data["kind"] for _, data in sent] == ["buyer.order_shipped"]

    def test_none_for_a_change_that_was_undone(self, world: World, sent: Sent) -> None:
        order = place(world, PaymentMethod.COD)
        sent.clear()

        escrow.transition(
            world.session,
            order.id,
            OrderStatus.SHIPPED,
            actor=world.seller,
            idempotency_key="k-undone",
            facts=escrow.Facts(**rider_facts(world)),  # type: ignore[arg-type]
            commit=False,
        )
        world.session.rollback()

        assert sent == []

    def test_a_parcel_at_the_pickup_point(self, world: World, buyer: User, sent: Sent) -> None:
        order = place(world, PaymentMethod.COD)
        sent.clear()

        notifications.pickup_ready(
            world.session,
            order_id=order.id,
            number=order.number,
            buyer_id=buyer.id,
            phone="9800000055",
            point="Ratna Park counter",
        )
        world.session.commit()

        # Where it is stays in the app: only what happened goes through Google.
        assert [data for _, data in sent] == [
            {"kind": "buyer.pickup_ready", "number": order.number, "order_id": str(order.id)}
        ]

    def test_an_answer_to_a_complaint(self, world: World, buyer: User, sent: Sent) -> None:
        notifications.complaint_answered(world.session, buyer.id, number="CP-000007")
        world.session.commit()

        assert sent == [([PHONE], {"kind": "buyer.complaint_answered", "number": "CP-000007"})]

    def test_nothing_about_products_or_for_sellers(
        self, client: TestClient, world: World, buyer: User, sent: Sent
    ) -> None:
        seller = world.session.get(User, world.seller.user_id)
        assert seller is not None
        users_service.set_password(seller, DEFAULT_PASSWORD)
        world.session.commit()
        register(client, app_login(client, seller.email), "sellers-phone")

        notifications.product_alert(
            world.session, buyer.id, "price_drop", slug="topi", name="Topi", price_paisa=9_900
        )
        world.session.commit()
        place(world, PaymentMethod.COD)

        assert [phones for phones, _ in sent] == [[PHONE]]

    def test_a_failure_does_not_break_the_order(
        self, world: World, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def boom(*_: object) -> None:
            raise RuntimeError("no thread left")

        monkeypatch.setattr(push, "enabled", lambda: True)
        monkeypatch.setattr(push, "send_later", boom)

        assert place(world, PaymentMethod.COD).status is OrderStatus.COD_PENDING


def test_without_a_key_no_phone_is_asked_for(
    client: TestClient, world: World, buyer: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    register(client, app_login(client, buyer.email))

    def unwanted(*_: object) -> None:
        raise AssertionError("sent without a key")

    monkeypatch.setattr(push, "send_later", unwanted)

    assert place(world, PaymentMethod.COD).status is OrderStatus.COD_PENDING
