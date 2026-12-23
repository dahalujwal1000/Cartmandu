"""`make demo-history`: a past for the demo shops, made by the shop's own rules."""

import importlib.util
import random
import subprocess
import sys
from collections import Counter
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.analytics import service as analytics
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer
from app.modules.catalog.service import KATHMANDU
from app.modules.escrow import books
from app.modules.escrow import service as escrow
from app.modules.escrow.models import Checkout, LedgerEntry, Order, OrderEvent, OrderStatus
from app.modules.notifications.models import Notification
from app.modules.users import service as users_service
from app.modules.users.service import UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import make_user

ROOT = Path(__file__).resolve().parents[4]
NOW = datetime(2026, 12, 23, 6, 0, tzinfo=UTC)
S = OrderStatus


@pytest.fixture(scope="module")
def script() -> Any:
    path = ROOT / "scripts" / "demo_history.py"
    if not path.exists():
        pytest.skip("scripts/ is not part of the API image")
    spec = importlib.util.spec_from_file_location("demo_history", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def shops(db_session: Session) -> Session:
    import_catalogue(
        db_session,
        [seller("SA"), seller("SB")],
        [
            product("K1", offers=[offer("SA", 200_000, stock=3), offer("SB", 190_000, stock=9)]),
            product("K2", offers=[offer("SA", 50_000, stock=0)]),
        ],
        demo_password="test-password-123",
    )
    make_user(db_session, UserRole.RIDER)
    db_session.commit()
    return db_session


def test_every_order_ended_and_its_money_adds_up(script: Any, shops: Session) -> None:
    made = script.make_history(shops, now=NOW)

    orders = shops.scalars(select(Order)).all()
    assert made == len(orders) > 20
    ended = Counter(order.status for order in orders)
    assert set(ended) == {S.COMPLETED, S.CANCELLED}
    assert ended[S.COMPLETED] > 5 * ended[S.CANCELLED]
    check = books.check(shops)
    assert (check.orders, check.problem_orders) == (made, 0)


def test_it_lies_in_the_past_and_in_order(script: Any, shops: Session) -> None:
    script.make_history(shops, now=NOW)

    first, last = shops.execute(
        select(func.min(Order.created_at), func.max(Order.created_at))
    ).one()
    assert NOW - timedelta(days=script.DAYS + 1) < first < NOW - timedelta(days=script.DAYS - 14)
    assert last < NOW
    latest_booking = shops.scalar(select(func.max(LedgerEntry.created_at)))
    latest_event = shops.scalar(select(func.max(OrderEvent.created_at)))
    assert latest_booking and latest_event and max(latest_booking, latest_event) < NOW
    for order in shops.scalars(select(Order).where(Order.status == S.COMPLETED)):
        times = [event.created_at for event in order.events]
        assert times == sorted(set(times))
        assert order.created_at <= times[0]
        assert order.completed_at is not None
        assert order.completed_at >= order.created_at + timedelta(hours=12)


def test_parcels_travel_in_the_daytime(script: Any, shops: Session) -> None:
    script.make_history(shops, now=NOW)

    moved = shops.scalars(
        select(OrderEvent.created_at).where(
            OrderEvent.to_status.in_((S.SHIPPED, S.COMPLETED, S.FAILED_DELIVERY))
        )
    ).all()
    hours = {moment.astimezone(KATHMANDU).hour for moment in moved}
    assert hours and hours <= set(range(8, 20))


def test_order_numbers_follow_the_dates(script: Any, shops: Session) -> None:
    script.make_history(shops, now=NOW)

    checkouts = shops.scalars(select(Checkout).order_by(Checkout.number)).all()
    placed = [checkout.created_at for checkout in checkouts]
    assert placed == sorted(placed)


def test_the_newest_order_stays_on_top(script: Any, shops: Session) -> None:
    shop = script.shops(shops)[0]
    buyer = make_user(shops, UserRole.BUYER)
    clock = script.Clock(NOW - timedelta(minutes=1))
    with script.set_back(shops, clock):
        rng = random.Random(1)  # noqa: S311
        newest = script.place(shops, shop, (buyer.id, "Sita Sharma"), "today", clock, rng)

    script.make_history(shops, now=NOW)

    everywhere, _ = escrow.panel_orders(shops, limit=5, offset=0)
    in_the_shop = escrow.list_orders(shops, seller_id=shop.id, limit=5, offset=0)
    assert everywhere[0].id == in_the_shop[0].id == newest.id


def test_many_parcels_may_arrive_in_the_same_minute(
    script: Any, shops: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def on_the_hour(day: date, first_hour: int, *_: Any) -> datetime:
        return datetime.combine(day, time(first_hour), KATHMANDU)

    monkeypatch.setattr(script, "at", on_the_hour)

    assert script.make_history(shops, now=NOW) > 20


def test_a_shop_joined_before_its_first_order(script: Any, shops: Session) -> None:
    script.make_history(shops, now=NOW)

    first_orders = shops.execute(
        select(Order.seller_id, func.min(Order.created_at)).group_by(Order.seller_id)
    ).all()
    assert len(first_orders) == 2
    for seller_id, first_order in first_orders:
        joined = users_service.joined_at(shops, seller_id)
        assert joined is not None and joined < first_order


def test_people_looked_before_they_bought(script: Any, shops: Session) -> None:
    script.make_history(shops, now=NOW)

    for seller_id in set(shops.scalars(select(Order.seller_id))):
        totals = analytics.seller_report(shops, seller_id, 30, now=NOW).totals
        assert totals.views > totals.cart_adds > totals.orders > 0


def test_todays_shop_is_left_alone(script: Any, shops: Session) -> None:
    def stock() -> list[tuple[Any, int]]:
        return [(o.id, o.stock) for o in shops.scalars(select(Offer).order_by(Offer.id))]

    before = stock()

    script.make_history(shops, now=NOW)

    shops.expire_all()
    assert stock() == before
    assert shops.scalar(select(func.count()).select_from(Notification)) == 0


def test_a_second_run_adds_nothing(script: Any, shops: Session) -> None:
    made = script.make_history(shops, now=NOW)

    assert script.make_history(shops, now=NOW + timedelta(days=3)) == 0
    assert shops.scalar(select(func.count()).select_from(Order)) == made


def test_it_asks_first_because_orders_cannot_be_deleted(
    script: Any, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(script, "get_sessionmaker", lambda: pytest.fail("touched the database"))

    assert script.main([]) == 1

    assert "YES=1" in capsys.readouterr().out


def test_it_knows_every_table_when_it_runs_on_its_own(script: Any) -> None:
    code = (
        "import runpy, sys; "
        "runpy.run_path(sys.argv[1], run_name='demo_history'); "
        "from app.core.db import Base; "
        "Base.metadata.sorted_tables"
    )

    ran = subprocess.run(  # noqa: S603
        [sys.executable, "-W", "error", "-c", code, script.__file__],
        capture_output=True,
        text=True,
        check=False,
    )

    assert ran.returncode == 0, ran.stderr[-500:]
