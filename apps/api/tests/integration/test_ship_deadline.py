"""The last day to send an order (ADR 0041): set at checkout, a reminder the morning before, and
an order that is still not sent afterwards is cancelled with a full refund."""

import uuid
from collections.abc import Callable
from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.catalog.models import Offer
from app.modules.delivery.models import DeliveryTask, TaskStatus
from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, Order, OrderEvent, OrderStatus
from app.modules.notifications.models import Notification
from app.modules.orders import unsent
from app.modules.payments.models import Payment, PaymentPurpose
from tests.integration.test_escrow import (
    QTY,
    World,
    cod_pending,
    failed,
    held,
    move,
    paid_held,
    rider_facts,
    shipped,
    world,
)
from tests.integration.test_notifications import kinds
from tests.integration.test_orders import ADDRESS, add, mock_payments, offers
from tests.integration.test_orders import place as place_order
from tests.integration.test_sellers import as_user, place, sa, shop

__all__ = ["as_user", "mock_payments", "offers", "sa", "shop", "world"]  # fixtures used below

API = "/api/v1"
S = OrderStatus
KATHMANDU = ZoneInfo("Asia/Kathmandu")
LAST_DAY = date(2026, 12, 20)
NEXT_DAY = LAST_DAY + timedelta(days=1)


def at(day: date, hour: int = 12, minute: int = 0) -> datetime:
    """A moment on a Kathmandu calendar day."""
    return datetime.combine(day, time(hour, minute), tzinfo=KATHMANDU)


def today() -> date:
    return datetime.now(KATHMANDU).date()


def due(w: World, order: Order, day: date = LAST_DAY) -> Order:
    order.ship_by = day
    w.session.commit()
    return order


class TestCheckoutSetsTheLastDay:
    def ship_by(self, client: TestClient, **address: str) -> tuple[date, date]:
        r = place_order(client, body={"address": {**ADDRESS, **address}})
        assert r.status_code == 201, r.text
        order = client.get(f"{API}/orders/{r.json()['orders'][0]['id']}").json()
        return date.fromisoformat(order["ship_by"]), date.fromisoformat(order["latest_date"])

    def test_the_seller_has_the_days_they_promise(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])  # delivered in 2 to 3 days
        last_day, latest = self.ship_by(client)
        assert last_day == latest == today() + timedelta(days=3)

    def test_the_days_on_the_road_are_not_the_sellers(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        last_day, latest = self.ship_by(
            client, province="Gandaki", district="Kaski", municipality="Pokhara"
        )
        assert last_day == today() + timedelta(days=3)
        assert latest > last_day

    def test_a_same_day_promise_still_leaves_two_full_days(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        db_session.execute(update(Offer).values(delivery_days_min=0, delivery_days_max=0))
        db_session.commit()
        add(client, offers["O1"])
        last_day, _ = self.ship_by(client)
        assert last_day == today() + timedelta(days=2)


class TestWhoMayEndAnOrder:
    def test_the_system_only_once_the_last_day_is_over(self, world: World) -> None:
        order = due(world, paid_held(world))
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.REFUNDED, escrow.SYSTEM, now=at(LAST_DAY, 23, 59))
        move(world, order, S.REFUNDED, escrow.SYSTEM, now=at(NEXT_DAY, 0, 0))
        assert held(world, order) == 0

    def test_never_an_order_without_a_last_day(self, world: World) -> None:
        """Orders from before this rule have none."""
        order = cod_pending(world)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.CANCELLED, escrow.SYSTEM, now=at(date(2030, 1, 1)))


class TestAfterAFailedDelivery:
    def fail(self, w: World, order: Order, moment: datetime) -> Order:
        move(w, order, S.SHIPPED, w.seller, **rider_facts(w))
        return move(
            w, order, S.FAILED_DELIVERY, w.rider, reason="not_home", now=moment, **rider_facts(w)
        )

    def test_the_seller_has_three_more_days(self, world: World) -> None:
        order = self.fail(world, due(world, paid_held(world)), at(NEXT_DAY))
        assert order.ship_by == NEXT_DAY + timedelta(days=3)

    def test_an_order_without_a_last_day_gets_none(self, world: World) -> None:
        assert self.fail(world, paid_held(world), at(NEXT_DAY)).ship_by is None

    def test_then_it_ends_with_the_money_back(self, world: World) -> None:
        order = self.fail(world, due(world, paid_held(world)), at(LAST_DAY))

        assert unsent.sweep(world.session, now=at(LAST_DAY + timedelta(days=3))).ended == 0
        assert unsent.sweep(world.session, now=at(LAST_DAY + timedelta(days=4))).ended == 1

        assert order.status is S.REFUNDED and held(world, order) == 0


class TestReminder:
    def test_comes_once_on_the_morning_before(self, world: World) -> None:
        order = due(world, cod_pending(world))
        day_before = LAST_DAY - timedelta(days=1)

        assert unsent.sweep(world.session, now=at(day_before, 7, 59)).reminded == 0
        assert unsent.sweep(world.session, now=at(day_before, 8, 0)).reminded == 1
        assert unsent.sweep(world.session, now=at(LAST_DAY)).reminded == 0

        note = world.session.scalars(
            select(Notification).where(Notification.kind == "seller.ship_reminder")
        ).one()
        assert note.user_id == world.seller.user_id and note.order_id == order.id
        assert note.payload["ship_by"] == LAST_DAY.isoformat()

    def test_a_new_last_day_brings_a_new_reminder(self, world: World) -> None:
        order = due(world, cod_pending(world))
        assert unsent.sweep(world.session, now=at(LAST_DAY)).reminded == 1
        due(world, order, LAST_DAY + timedelta(days=3))
        assert unsent.sweep(world.session, now=at(LAST_DAY + timedelta(days=3))).reminded == 1

    def test_not_when_every_delivery_attempt_is_used_up(self, world: World) -> None:
        order = due(world, failed(world))
        for attempt in (1, 2, 3):
            world.session.add(
                DeliveryTask(
                    order_id=order.id,
                    rider_id=world.rider.user_id,
                    attempt_no=attempt,
                    status=TaskStatus.FAILED,
                )
            )
        world.session.commit()
        assert unsent.sweep(world.session, now=at(LAST_DAY)).reminded == 0

    def test_not_for_an_order_that_has_left(self, world: World) -> None:
        due(world, shipped(world))
        assert unsent.sweep(world.session, now=at(LAST_DAY)).reminded == 0


class TestAfterTheLastDay:
    @pytest.mark.parametrize(
        ("start", "end"),
        [
            (paid_held, S.REFUNDED),
            (cod_pending, S.CANCELLED),
            (lambda w: cod_pending(w, deposit=True), S.REFUNDED),
        ],
        ids=["prepaid", "cash", "deposit"],
    )
    def test_an_unsent_order_is_cancelled_and_all_money_goes_back(
        self, world: World, start: Callable[[World], Order], end: OrderStatus
    ) -> None:
        order = due(world, start(world))
        before = world.stock()

        assert unsent.sweep(world.session, now=at(LAST_DAY, 23, 59)).ended == 0
        assert unsent.sweep(world.session, now=at(NEXT_DAY, 0, 1)).ended == 1
        assert unsent.sweep(world.session, now=at(NEXT_DAY, 0, 16)).ended == 0

        world.session.expire_all()
        assert order.status is end
        assert held(world, order) == 0 and world.stock() == before + QTY
        last = world.session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id)
            .order_by(OrderEvent.created_at.desc())
        ).first()
        assert last is not None
        assert (last.actor_role, last.reason) == (ActorRole.SYSTEM, "not_sent_in_time")

    def test_both_sides_are_told_why(self, world: World) -> None:
        due(world, paid_held(world))
        unsent.sweep(world.session, now=at(NEXT_DAY))
        assert kinds(world.session, world.buyer.user_id)[-1] == "buyer.order_not_sent"
        assert kinds(world.session, world.seller.user_id)[-1] == "seller.order_not_sent"

    def test_an_order_that_has_left_is_not_touched(self, world: World) -> None:
        order = due(world, shipped(world, prepaid=True))
        assert unsent.sweep(world.session, now=at(NEXT_DAY)).ended == 0
        assert order.status is S.SHIPPED

    def test_one_bad_order_does_not_hold_up_the_others(
        self, world: World, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        bad, good = due(world, cod_pending(world)), due(world, cod_pending(world))
        bad_id = bad.id
        real = escrow.transition

        def flaky(session: Session, order_id: uuid.UUID, *args: Any, **kwargs: Any) -> Order:
            if order_id == bad_id:
                raise RuntimeError("broken")
            return real(session, order_id, *args, **kwargs)

        monkeypatch.setattr(escrow, "transition", flaky)

        assert unsent.sweep(world.session, now=at(NEXT_DAY)).ended == 1

        world.session.expire_all()
        assert (bad.status, good.status) == (S.COD_PENDING, S.CANCELLED)

    @pytest.mark.usefixtures("mock_payments")
    def test_an_online_payment_goes_back_through_the_gateway(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        body = place_order(client, "esewa").json()
        payment_id = body["payment"]["url"].split("payment=")[1].split("&")[0]
        client.post(
            f"{API}/payments/{payment_id}/confirm",
            json={"params": {"status": "success", "ref": "MOCK-1"}},
        )

        unsent.sweep(db_session, now=at(today() + timedelta(days=4)))

        order = client.get(f"{API}/orders/{body['orders'][0]['id']}").json()
        assert order["status"] == "REFUNDED"
        assert order["refund"]["amount_paisa"] == order["total_paisa"]
        refund = db_session.scalars(
            select(Payment).where(Payment.purpose == PaymentPurpose.REFUND)
        ).one()
        assert refund.amount_paisa == order["total_paisa"]


class TestWhatEachSideSees:
    def test_the_buyer_sees_the_last_day_until_the_parcel_leaves(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        order_id = place_order(client).json()["orders"][0]["id"]
        assert client.get(f"{API}/orders/{order_id}").json()["ship_by"] is not None

        db_session.execute(update(Order).values(status=S.SHIPPED))
        db_session.commit()

        assert client.get(f"{API}/orders/{order_id}").json()["ship_by"] is None

    def test_the_seller_works_through_the_soonest_first(
        self, sa: TestClient, db_session: Session, shop: dict[str, Any]
    ) -> None:
        buyer_id = shop["SB"]  # any other account can buy
        days = (today() + timedelta(days=5), today(), None, today() + timedelta(days=1))
        for day in days:
            order = place(db_session, buyer_id, shop["SA"].id, shop["offers"]["K1"])
            order.ship_by = day
        db_session.commit()

        rows = sa.get(f"{API}/seller/orders", params={"view": "to_ship"}).json()["items"]

        # No last day means it was placed before there was one: it has waited longest.
        assert [r["ship_by"] for r in rows] == [
            None,
            today().isoformat(),
            (today() + timedelta(days=1)).isoformat(),
            (today() + timedelta(days=5)).isoformat(),
        ]
        orders = sa.get(f"{API}/seller/dashboard").json()["orders"]
        assert (orders["to_ship"], orders["last_day"]) == (4, 1)
