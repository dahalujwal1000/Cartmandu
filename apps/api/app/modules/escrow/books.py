"""Does the money of the whole shop add up? Checked once a day and shown to admins (ADR 0006).

Escrow keeps the rules while it books; this looks at the result afterwards, so a bug or a hand in
the database does not stay unseen. It only reads the ledger and writes down what it found.
"""

import logging
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.modules.escrow import books_repository, invariants
from app.modules.escrow.books_repository import Row
from app.modules.escrow.ledger import Leg
from app.modules.escrow.models import Direction, LedgerAccount, LedgerCheck

__all__ = ["LedgerCheck", "check", "check_if_due", "latest"]

log = logging.getLogger(__name__)

# Enough to work on; `problem_orders` counts them all.
NAMED_PROBLEMS = 50


def check(session: Session, *, now: datetime | None = None) -> LedgerCheck:
    """Check every order and keep the result. The caller commits."""
    result = LedgerCheck(
        checked_at=now or datetime.now(UTC),
        orders=0,
        postings=0,
        debits_paisa=0,
        credits_paisa=0,
        balances=dict.fromkeys(map(str, LedgerAccount), 0),
        problem_orders=0,
        problems=[],
    )
    for rows in books_repository.orders_with_entries(session):
        _add(result, rows)
    session.add(result)
    session.flush()
    if result.problem_orders:
        numbers = ", ".join(problem["number"] for problem in result.problems)
        log.error("the money of %d orders does not add up: %s", result.problem_orders, numbers)
    return result


def _add(result: LedgerCheck, rows: Sequence[Row]) -> None:
    """Count one order, and name it if its money is wrong."""
    postings: dict[uuid.UUID, list[Leg]] = {}
    for row in rows:
        if row.posting_id and row.account and row.direction and row.amount_paisa:
            leg = Leg(row.account, row.direction, row.amount_paisa)
            postings.setdefault(row.posting_id, []).append(leg)
            credit = leg.direction is Direction.CREDIT
            result.credits_paisa += leg.amount_paisa if credit else 0
            result.debits_paisa += 0 if credit else leg.amount_paisa
            result.balances[leg.account] += leg.amount_paisa if credit else -leg.amount_paisa
    result.orders += 1
    result.postings += len(postings)

    order = rows[0]
    money = invariants.OrderMoney(
        order.status, order.total_paisa, order.deposit_paisa, order.discount_paisa
    )
    found = invariants.problems(money, postings)
    if not found:
        return
    result.problem_orders += 1
    if len(result.problems) < NAMED_PROBLEMS:
        result.problems.append(
            {
                "order_id": str(order.order_id),
                "number": f"CM-{order.checkout_number:06d}-{order.seq}",
                "status": order.status.value,
                "codes": list(dict.fromkeys(problem.code.value for problem in found)),
            }
        )


def check_if_due(
    session: Session, *, every: timedelta, now: datetime | None = None
) -> LedgerCheck | None:
    """Once in `every`, however often the server starts. Half of it is close enough: the last
    round may have ended a moment later than this one begins."""
    now = now or datetime.now(UTC)
    last = latest(session, 1)
    if last and now - last[0].checked_at < every / 2:
        return None
    return check(session, now=now)


def latest(session: Session, limit: int) -> list[LedgerCheck]:
    """The last checks, newest first."""
    return books_repository.latest(session, limit)
