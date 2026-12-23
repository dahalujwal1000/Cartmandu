"""The daily check of the whole ledger: does the money of every order add up (ADR 0006)?"""

from collections.abc import Callable
from contextlib import nullcontext
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.jobs import ledger_check
from app.modules.escrow import books
from app.modules.escrow.models import LedgerAccount, OrderStatus, PaymentMethod
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_escrow import (
    TOTAL,
    World,
    _plant,
    move,
    paid_held,
    place,
    world,  # noqa: F401 - a fixture
)

A = LedgerAccount
S = OrderStatus
LEDGER = "/api/v1/admin/ledger"


def test_an_empty_shop_adds_up(db_session: Session) -> None:
    check = books.check(db_session)

    assert (check.orders, check.postings, check.problem_orders) == (0, 0, 0)
    assert check.debits_paisa == check.credits_paisa == 0


def test_the_sums_of_all_orders(world: World) -> None:  # noqa: F811
    paid_held(world)
    paid_held(world)
    place(world, PaymentMethod.COD)  # no money yet

    check = books.check(world.session)

    assert (check.orders, check.problem_orders, check.problems) == (3, 0, [])
    assert check.debits_paisa == check.credits_paisa == 2 * TOTAL
    assert check.balances == {
        "buyer": -2 * TOTAL,
        "escrow": 2 * TOTAL,
        "seller": 0,
        "platform": 0,
        "cod_collected": 0,
        "promotion": 0,
    }


def test_an_order_whose_money_does_not_add_up_is_named(world: World) -> None:  # noqa: F811
    paid_held(world)
    broken = paid_held(world)
    _plant(world, broken, (A.ESCROW, "debit", 100), (A.BUYER, "credit", 90))

    check = books.check(world.session)

    assert check.problem_orders == 1
    assert check.problems == [
        {
            "order_id": str(broken.id),
            "number": broken.number,
            "status": "PAID_HELD",
            "codes": ["unbalanced", "total_not_held"],
        }
    ]
    assert check.debits_paisa - check.credits_paisa == 10


def test_a_cancelled_order_without_money_is_fine(world: World) -> None:  # noqa: F811
    order = place(world, PaymentMethod.ESEWA)
    move(world, order, S.CANCELLED, world.buyer)

    assert books.check(world.session).problem_orders == 0


class TestDailyJob:
    def test_checks_once_a_day_also_when_the_server_starts_again(self, world: World) -> None:  # noqa: F811
        world.session.commit()
        now = datetime.now(UTC)

        assert books.check_if_due(world.session, now=now, every=timedelta(days=1)) is not None
        assert books.check_if_due(world.session, now=now, every=timedelta(days=1)) is None
        later = now + timedelta(days=1)
        assert books.check_if_due(world.session, now=later, every=timedelta(days=1)) is not None

    def test_problems_are_an_error_in_the_log(
        self,
        world: World,  # noqa: F811
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        broken = paid_held(world)
        _plant(world, broken, (A.ESCROW, "debit", 1), (A.BUYER, "credit", 1))
        world.session.commit()

        books.check(world.session)

        (record,) = [r for r in caplog.records if r.levelname == "ERROR"]
        assert broken.number in record.getMessage()

    def test_the_job_checks_and_says_what_it_found(
        self, db_session: Session, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            ledger_check, "get_sessionmaker", lambda: lambda: nullcontext(db_session)
        )

        assert ledger_check.run_once() == {"orders": 0, "problem_orders": 0}
        assert ledger_check.run_once() is None


class TestPage:
    def test_nothing_before_the_first_check(
        self, as_user: Callable[..., TestClient], db_session: Session
    ) -> None:
        client = as_user(make_user(db_session, UserRole.ADMIN))

        assert client.get(LEDGER).json() == {"latest": None, "earlier": []}
        assert client.get("/api/v1/admin/overview").json()["ledger_problems"] == 0

    def test_an_admin_can_check_now(
        self,
        as_user: Callable[..., TestClient],
        world: World,  # noqa: F811
    ) -> None:
        broken = paid_held(world)
        _plant(world, broken, (A.ESCROW, "debit", 1), (A.BUYER, "credit", 1))
        world.session.commit()
        client = as_user(make_user(world.session, UserRole.ADMIN))

        first = client.post(f"{LEDGER}/check", headers=csrf_headers(client))
        second = client.post(f"{LEDGER}/check", headers=csrf_headers(client))
        page = client.get(LEDGER).json()

        assert first.status_code == second.status_code == 201, first.text
        assert page["latest"] == second.json()
        assert [row["id"] for row in page["earlier"]] == [first.json()["id"]]
        assert page["latest"]["problems"][0]["number"] == broken.number
        assert page["latest"]["came_in"] == {"buyers_paisa": TOTAL - 1, "promotion_paisa": 0}
        assert page["latest"]["is_now"] == {
            "held_paisa": TOTAL - 1,
            "sellers_paisa": 0,
            "commission_paisa": 0,
            "cod_paisa": 0,
        }
        assert client.get("/api/v1/admin/overview").json()["ledger_problems"] == 1

    def test_only_for_admins(
        self, as_user: Callable[..., TestClient], client: TestClient, db_session: Session
    ) -> None:
        seller = as_user(make_user(db_session, UserRole.SELLER))

        assert client.get(LEDGER).status_code == 401
        assert seller.get(LEDGER).status_code == 403
        assert seller.post(f"{LEDGER}/check", headers=csrf_headers(seller)).status_code == 403
