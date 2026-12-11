# ruff: noqa: F811 (fixtures shared from test_delivery and test_reviews)
"""Order updates by SMS as well as email (Nepal roadmap N7). Both channels are stubs."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.escrow.models import OrderStatus
from app.modules.notifications import service as notifications_service
from app.modules.notifications.models import Channel
from app.modules.notifications.service import OrderChange
from app.modules.users.models import User
from tests.factories.users import csrf_headers
from tests.integration.test_delivery import (  # noqa: F401 (fixtures)
    FakeSender,
    at_door,
    catalogue,
    clients,
    only_task,
    outbox,
    verify,
    world,
)
from tests.integration.test_reviews import as_user, buy, named, shop  # noqa: F401

API = "/api/v1"
PHONE = "9800000044"  # synthetic


class Recorder:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str, Channel, str]] = []

    def send(self, kind: str, subject: str, channel: Channel, contact: str) -> None:
        self.sent.append((kind, subject, channel, contact))


@pytest.fixture
def sent(monkeypatch: pytest.MonkeyPatch) -> Recorder:
    fake = Recorder()
    monkeypatch.setattr(notifications_service, "sender", fake)
    return fake


def ship_notice(session: Session, shop: dict[str, Any], buyer: User, sent: Recorder) -> str:
    """Tell the buyer their order shipped (T7), as escrow does, and commit."""
    order = buy(session, shop, buyer, status=OrderStatus.SHIPPED)
    sent.sent.clear()  # placing the order sent its own messages
    notifications_service.order_changed(
        session,
        OrderChange(
            transition="T7",
            order_id=order.id,
            number=order.number,
            buyer_id=buyer.id,
            seller_id=shop["SA"].id,
            actor_id=shop["SA"].id,
        ),
    )
    session.commit()
    return order.number


def with_phone(session: Session, name: str) -> User:
    user = named(session, name)
    user.phone = PHONE
    session.commit()
    return user


def channels(sent: Recorder) -> list[tuple[Channel, str]]:
    return [(channel, contact) for _, _, channel, contact in sent.sent]


def test_a_key_update_goes_by_email_and_sms(
    db_session: Session, shop: dict[str, Any], sent: Recorder
) -> None:
    buyer = with_phone(db_session, "Sita Phone")

    number = ship_notice(db_session, shop, buyer, sent)

    assert channels(sent) == [(Channel.EMAIL_STUB, buyer.email), (Channel.SMS_STUB, PHONE)]
    assert {s[:2] for s in sent.sent} == {("buyer.order_shipped", f"order {number}")}


def test_turning_sms_off_sends_email_only(
    db_session: Session,
    shop: dict[str, Any],
    sent: Recorder,
    as_user: Callable[[User], TestClient],
) -> None:
    buyer = with_phone(db_session, "Sita Phone")
    client = as_user(buyer)
    assert client.get(f"{API}/auth/me/notifications").json()["sms_updates"] is True

    r = client.put(
        f"{API}/auth/me/notifications",
        json={"items": [], "sms_updates": False},
        headers=csrf_headers(client),
    )
    assert r.status_code == 200, r.text
    assert (r.json()["sms_updates"], r.json()["has_phone"]) == (False, True)

    ship_notice(db_session, shop, buyer, sent)
    assert channels(sent) == [(Channel.EMAIL_STUB, buyer.email)]


def test_without_a_phone_only_email_goes(
    db_session: Session, shop: dict[str, Any], sent: Recorder
) -> None:
    buyer = named(db_session, "No Phone")

    ship_notice(db_session, shop, buyer, sent)

    assert channels(sent) == [(Channel.EMAIL_STUB, buyer.email)]


def test_other_updates_stay_email_only(
    db_session: Session, shop: dict[str, Any], sent: Recorder
) -> None:
    buyer = with_phone(db_session, "Sita Phone")
    order = buy(db_session, shop, buyer, status=OrderStatus.DISPUTED)
    sent.sent.clear()

    notifications_service.order_changed(
        db_session,
        OrderChange("T15", order.id, order.number, buyer.id, shop["SA"].id, None),
    )
    db_session.commit()

    to_buyer = [c for c in channels(sent) if c[1] in (buyer.email, PHONE)]
    assert to_buyer == [(Channel.EMAIL_STUB, buyer.email)]


def test_a_muted_update_sends_nothing_outside_the_app(
    db_session: Session,
    shop: dict[str, Any],
    sent: Recorder,
    as_user: Callable[[User], TestClient],
) -> None:
    buyer = with_phone(db_session, "Sita Phone")
    client = as_user(buyer)
    client.put(
        f"{API}/auth/me/notifications",
        json={"items": [{"kind": "order_shipped", "outside_app": False}]},
        headers=csrf_headers(client),
    )

    ship_notice(db_session, shop, buyer, sent)

    assert sent.sent == []


def test_update_texts_never_carry_the_delivery_code(
    world: dict[str, Any], outbox: FakeSender, sent: Recorder
) -> None:
    task, code = at_door(world, outbox)
    assert verify(world["rider"], task["id"], code).status_code == 200

    sms = [s for s in sent.sent if s[2] is Channel.SMS_STUB]
    assert sms, "the guest buyer has only a phone, so updates go by SMS"
    assert all(code not in " ".join(map(str, s)) for s in sms)
    assert len(outbox.sent) == 1  # the code went once, in its own message
