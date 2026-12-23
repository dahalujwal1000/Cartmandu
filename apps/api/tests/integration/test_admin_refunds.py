"""Money that an admin's decision gives back must also leave through the gateway it came by."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow
from app.modules.escrow.models import Order, OrderStatus
from app.modules.payments import missed_refunds
from app.modules.payments.models import Payment, PaymentPurpose, PaymentStatus
from tests.integration.test_admin import (
    admin,
    as_user,
    disputed_at_door,
    failed_three_times,
    outbox,
    place,
    post,
    shop,
)
from tests.integration.test_orders import mock_payments

__all__ = ["admin", "as_user", "mock_payments", "outbox", "shop"]  # fixtures used below

pytestmark = pytest.mark.usefixtures("mock_payments")
REASON = "The parcel never came"


def paid_online(session: Session, order: Order) -> None:
    session.add(
        Payment(
            checkout_id=order.checkout_id,
            gateway="esewa",
            mode="mock",
            purpose=PaymentPurpose.PREPAID,
            status=PaymentStatus.COMPLETED,
            amount_paisa=order.total_paisa,
            gateway_txn_id=f"MOCK-{order.number}",
        )
    )
    session.commit()


def refunds(session: Session) -> list[tuple[Any, int, PaymentStatus]]:
    session.expire_all()
    rows = session.scalars(select(Payment).where(Payment.purpose == PaymentPurpose.REFUND))
    return [(r.order_id, r.amount_paisa, r.status) for r in rows]


@pytest.mark.parametrize("again", [1, 2], ids=["pressed once", "pressed twice"])
def test_a_dispute_won_by_the_buyer_sends_the_money_back_once(
    admin: TestClient, shop: dict[str, Any], db_session: Session, again: int
) -> None:
    order = disputed_at_door(db_session, shop)
    paid_online(db_session, order)

    for _ in range(again):
        body = {"outcome": "refund", "reason": REASON}
        r = post(admin, f"/admin/disputes/{order.id}/resolve", body, key="resolve-0001")
        assert r.status_code == 200, r.text

    assert refunds(db_session) == [(order.id, order.total_paisa, PaymentStatus.COMPLETED)]


def test_a_dispute_won_by_the_seller_sends_nothing_back(
    admin: TestClient, shop: dict[str, Any], db_session: Session
) -> None:
    order = disputed_at_door(db_session, shop)
    paid_online(db_session, order)
    body = {"outcome": "release", "reason": "Confirmed by phone"}
    post(admin, f"/admin/disputes/{order.id}/resolve", body, key="resolve-0002")
    assert refunds(db_session) == []


@pytest.mark.parametrize("again", [1, 2], ids=["pressed once", "pressed twice"])
def test_closing_a_failed_delivery_sends_the_money_back_once(
    admin: TestClient, shop: dict[str, Any], db_session: Session, again: int
) -> None:
    order = failed_three_times(db_session, shop)
    paid_online(db_session, order)

    for _ in range(again):
        url = f"/admin/flagged-orders/{order.id}/close"
        r = post(admin, url, {"reason": "Nobody was ever home"}, key="close-0001")
        assert r.status_code == 200, r.text

    assert refunds(db_session) == [(order.id, order.total_paisa, PaymentStatus.COMPLETED)]


class TestRefundsThatWereNeverSent:
    """The order was closed, then the server stopped before it asked the gateway."""

    def closed(self, session: Session, shop: dict[str, Any], *, ago: timedelta) -> Order:
        order = place(session, shop)
        escrow.transition(
            session,
            order.id,
            OrderStatus.REFUNDED,
            actor=escrow.Actor(escrow.ActorRole.BUYER, order.buyer_id),
            idempotency_key="cancel-1",
        )
        moment = datetime.now(UTC) - ago
        session.execute(update(Order).where(Order.id == order.id).values(updated_at=moment))
        session.commit()
        return order

    def test_the_next_sweep_sends_them_once(
        self, shop: dict[str, Any], db_session: Session
    ) -> None:
        order = self.closed(db_session, shop, ago=timedelta(minutes=11))
        paid_online(db_session, order)

        assert missed_refunds.send(db_session) == 1
        assert missed_refunds.send(db_session) == 0

        assert refunds(db_session) == [(order.id, order.total_paisa, PaymentStatus.COMPLETED)]

    def test_an_order_closed_just_now_is_left_to_its_own_request(
        self, shop: dict[str, Any], db_session: Session
    ) -> None:
        paid_online(db_session, self.closed(db_session, shop, ago=timedelta(minutes=1)))
        assert missed_refunds.send(db_session) == 0

    def test_an_order_never_paid_online_has_nothing_to_send(
        self, shop: dict[str, Any], db_session: Session
    ) -> None:
        self.closed(db_session, shop, ago=timedelta(minutes=11))
        assert missed_refunds.send(db_session) == 0
