"""The payout history as a file for a shop's bookkeeping."""

import csv
import io
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, LedgerEntry, OrderStatus
from app.modules.sellers import payouts
from app.modules.users.models import User
from tests.integration.test_payout_holds import (
    API,
    COMMISSION,
    KETTLE_TOTAL,
    NET,
    as_user,
    buyer,
    by_buyer,
    delivered,
    rider,
    sa,
    sb,
    shop,
    today,
)

__all__ = ["as_user", "buyer", "delivered", "rider", "sa", "sb", "shop"]  # fixtures used below


def rupees(paisa: int) -> str:
    return f"{paisa / 100:.2f}"


def statement(c: TestClient) -> list[dict[str, str]]:
    r = c.get(f"{API}/seller/payouts/statement")
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "text/csv; charset=utf-8"
    assert r.headers["content-disposition"] == 'attachment; filename="cartmandu-payouts.csv"'
    assert r.text.startswith("\ufeff")  # Excel reads it as UTF-8
    return list(csv.DictReader(io.StringIO(r.text.removeprefix("\ufeff"))))


def test_every_line_says_when_which_order_and_how_much(sa: TestClient, delivered: Any) -> None:
    order = delivered()

    assert statement(sa) == [
        {
            "date": today().isoformat(),
            "order": order.number,
            "what": "released",
            "order_npr": rupees(KETTLE_TOTAL),
            "commission_npr": rupees(COMMISSION),
            "to_you_npr": rupees(NET),
        }
    ]


def test_money_taken_back_is_negative_and_the_lines_add_up_to_the_balance(
    sa: TestClient, db_session: Session, delivered: Any, shop: dict[str, Any]
) -> None:
    delivered()
    returned = delivered()
    by_buyer(db_session, returned, OrderStatus.RETURN_REQUESTED)
    escrow.transition(
        db_session,
        returned.id,
        OrderStatus.REFUNDED,
        actor=escrow.Actor(ActorRole.SELLER, shop["SA"].id),
        idempotency_key="refund",
        facts=escrow.Facts(item_received=True),
    )

    lines = statement(sa)

    back = [line for line in lines if line["what"] == "refunded_after_completion"]
    assert [line["order"] for line in back] == [returned.number]
    assert float(back[0]["to_you_npr"]) == -NET / 100
    balance = sa.get(f"{API}/seller/payouts").json()["balance_paisa"]
    assert round(sum(float(line["to_you_npr"]) for line in lines) * 100) == balance == NET


def test_it_has_every_line_and_not_only_the_first_page(
    sa: TestClient, delivered: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr(payouts, "STATEMENT_STEP", 2)
    orders = {delivered().number for _ in range(5)}

    assert {line["order"] for line in statement(sa)} == orders


def test_a_shop_sees_only_its_own_lines(
    sb: TestClient, db_session: Session, delivered: Any, buyer: User
) -> None:
    delivered()

    assert statement(sb) == []
    assert db_session.query(LedgerEntry).count() > 0
