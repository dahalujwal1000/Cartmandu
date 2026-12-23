# ruff: noqa: F811 (fixtures shared from test_reviews)
"""One honest number for a shop: how many of its orders went well, and why the others did not
(ADR 0043)."""

from collections.abc import Callable
from datetime import UTC, datetime, time, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, Order, OrderStatus
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import make_user
from tests.integration.test_reviews import as_user, buy, named, shop, write  # noqa: F401
from tests.integration.test_sellers import place

API = "/api/v1"
S = OrderStatus


def reached(session: Session, order: Order, *, days_late: int = 0) -> Order:
    """The order was delivered on its promised last day, or some days after it."""
    day = order.latest_date + timedelta(days=days_late)
    session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(completed_at=datetime.combine(day, time(6), tzinfo=UTC))
    )
    session.commit()
    return order


def delivered(session: Session, shop: dict[str, Any], buyer: User, n: int = 1) -> None:
    for _ in range(n):
        reached(session, buy(session, shop, buyer))


def ended_by(session: Session, order: Order, role: ActorRole, user: User | None = None) -> None:
    escrow.transition(
        session,
        order.id,
        S.REFUNDED,
        actor=escrow.Actor(role, user.id if user else None),
        idempotency_key=f"end-{order.id}",
    )


def failed_at_the_door(session: Session, shop: dict[str, Any], buyer: User) -> Order:
    rider = make_user(session, UserRole.RIDER)
    order = place(session, buyer, shop["SA"].id, shop["kettle"])
    facts = escrow.Facts(rider_id=rider.id)
    for target, actor, reason in (
        (S.SHIPPED, escrow.Actor(ActorRole.SELLER, shop["SA"].id), None),
        (S.FAILED_DELIVERY, escrow.Actor(ActorRole.RIDER, rider.id), "refused"),
    ):
        escrow.transition(
            session,
            order.id,
            target,
            actor=actor,
            reason=reason,
            facts=facts,
            idempotency_key=f"{target.value}-{order.id}",
        )
    return order


@pytest.fixture
def maya(db_session: Session) -> User:
    return named(db_session, "Maya Gurung")


def record(client: TestClient, shop: dict[str, Any]) -> Any:
    return client.get(f"{API}/shops/{shop['SA'].seller_profile.slug}").json()["record"]


class TestWhatCounts:
    def test_every_order_counts_once_and_the_reasons_add_up(
        self,
        client: TestClient,
        db_session: Session,
        shop: dict[str, Any],
        maya: User,
        as_user: Callable[[User], TestClient],
    ) -> None:
        delivered(db_session, shop, maya, 8)
        reached(db_session, buy(db_session, shop, maya), days_late=2)
        ended_by(
            db_session,
            place(db_session, maya, shop["SA"].id, shop["kettle"]),
            ActorRole.SELLER,
            shop["SA"],
        )
        reached(db_session, buy(db_session, shop, maya, status=S.REFUNDED), days_late=2)
        hari = named(db_session, "Hari Thapa")
        delivered(db_session, shop, hari)
        assert write(as_user(hari), {"rating": 2, "body": "Stopped after a day."}).is_success

        assert record(client, shop) == {
            "orders": 12,
            "good": 8,
            "late": 1,
            "cancelled": 1,
            "returned": 1,
            "poorly_rated": 1,
        }

    def test_an_order_whose_last_day_passed_counts_as_cancelled(
        self, client: TestClient, db_session: Session, shop: dict[str, Any], maya: User
    ) -> None:
        delivered(db_session, shop, maya, 9)
        order = place(db_session, maya, shop["SA"].id, shop["kettle"])
        db_session.execute(
            update(Order).where(Order.id == order.id).values(ship_by=order.earliest_date)
        )
        ended_by(db_session, order, ActorRole.SYSTEM)

        shown = record(client, shop)

        assert (shown["orders"], shown["good"], shown["cancelled"]) == (10, 9, 1)

    def test_what_the_buyer_ended_does_not_count(
        self, client: TestClient, db_session: Session, shop: dict[str, Any], maya: User
    ) -> None:
        delivered(db_session, shop, maya, 10)
        order = place(db_session, maya, shop["SA"].id, shop["kettle"])
        ended_by(db_session, order, ActorRole.BUYER, maya)
        refused = failed_at_the_door(db_session, shop, maya)
        ended_by(db_session, refused, ActorRole.SELLER, shop["SA"])
        buy(db_session, shop, maya, status=S.CANCELLED)  # never paid
        buy(db_session, shop, maya, status=S.SHIPPED)  # still on its way

        shown = record(client, shop)

        assert (shown["orders"], shown["good"]) == (10, 10)

    def test_a_second_trip_to_the_door_is_not_held_against_the_shop(
        self, client: TestClient, db_session: Session, shop: dict[str, Any], maya: User
    ) -> None:
        delivered(db_session, shop, maya, 9)
        order = failed_at_the_door(db_session, shop, maya)
        db_session.execute(update(Order).where(Order.id == order.id).values(status=S.COMPLETED))
        reached(db_session, order, days_late=3)

        shown = record(client, shop)

        assert (shown["orders"], shown["good"], shown["late"]) == (10, 10, 0)

    @pytest.mark.parametrize("status", [S.RETURN_REQUESTED, S.DISPUTED])
    def test_an_open_return_waits_for_its_decision(
        self,
        client: TestClient,
        db_session: Session,
        shop: dict[str, Any],
        maya: User,
        status: OrderStatus,
    ) -> None:
        delivered(db_session, shop, maya, 9)
        reached(db_session, buy(db_session, shop, maya, status=status))

        assert record(client, shop)["good"] == 10

    def test_only_the_last_ninety_days(
        self, client: TestClient, db_session: Session, shop: dict[str, Any], maya: User
    ) -> None:
        delivered(db_session, shop, maya, 10)
        old = reached(db_session, buy(db_session, shop, maya), days_late=9)
        db_session.execute(
            update(Order)
            .where(Order.id == old.id)
            .values(created_at=datetime.now(UTC) - timedelta(days=91))
        )
        db_session.commit()

        assert record(client, shop)["orders"] == 10


class TestWhereItShows:
    def test_a_few_orders_never_look_like_a_record(
        self, client: TestClient, db_session: Session, shop: dict[str, Any], maya: User
    ) -> None:
        delivered(db_session, shop, maya, 9)

        body = client.get(f"{API}/shops/{shop['SA'].seller_profile.slug}").json()

        assert (body["record"], body["record_from"], body["orders_completed"]) == (None, 10, 9)
        [offer] = client.get(f"{API}/products/product-k1").json()["variants"][0]["offers"]
        assert offer["seller_record"] is None

    def test_each_offer_carries_the_record_of_its_seller(
        self, client: TestClient, db_session: Session, shop: dict[str, Any], maya: User
    ) -> None:
        delivered(db_session, shop, maya, 9)
        reached(db_session, buy(db_session, shop, maya), days_late=1)

        [offer] = client.get(f"{API}/products/product-k1").json()["variants"][0]["offers"]

        assert offer["seller_record"] == {"orders": 10, "good": 9}

    def test_the_seller_sees_it_grow_from_the_first_order(
        self,
        db_session: Session,
        shop: dict[str, Any],
        maya: User,
        as_user: Callable[[User], TestClient],
    ) -> None:
        delivered(db_session, shop, maya, 2)
        reached(db_session, buy(db_session, shop, maya), days_late=1)

        body = as_user(shop["SA"]).get(f"{API}/seller/dashboard").json()

        assert body["record_from"] == 10
        assert (body["record"]["orders"], body["record"]["good"], body["record"]["late"]) == (
            3,
            2,
            1,
        )
