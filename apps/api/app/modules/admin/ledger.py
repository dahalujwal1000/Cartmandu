"""The money check: the last look at the whole ledger, for admins (ADR 0006). It only reads."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.modules.escrow import books
from app.modules.escrow.service import LedgerAccount

A = LedgerAccount
SHOWN_CHECKS = 15  # the last one, and two weeks before it


class LedgerProblem(BaseModel):
    order_id: uuid.UUID
    number: str
    status: str
    codes: list[str] = Field(description="What is wrong, e.g. `unbalanced`, `escrow_left`")


class CameIn(BaseModel):
    buyers_paisa: int = Field(description="Paid by buyers, less what went back to them")
    promotion_paisa: int = Field(description="Discounts Cartmandu paid")


class IsNow(BaseModel):
    held_paisa: int = Field(description="Held by Cartmandu until the delivery is confirmed")
    sellers_paisa: int
    commission_paisa: int
    cod_paisa: int = Field(description="Cash collected and not yet divided; always 0")


class LedgerCheckOut(BaseModel):
    id: uuid.UUID
    checked_at: datetime
    orders: int
    postings: int
    debits_paisa: int
    credits_paisa: int
    came_in: CameIn
    is_now: IsNow
    problem_orders: int
    problems: list[LedgerProblem] = Field(description="At most 50 of them")


class EarlierCheck(BaseModel):
    id: uuid.UUID
    checked_at: datetime
    orders: int
    problem_orders: int


class LedgerPage(BaseModel):
    latest: LedgerCheckOut | None
    earlier: list[EarlierCheck]


def _out(check: books.LedgerCheck) -> LedgerCheckOut:
    balances = check.balances
    return LedgerCheckOut(
        id=check.id,
        checked_at=check.checked_at,
        orders=check.orders,
        postings=check.postings,
        debits_paisa=check.debits_paisa,
        credits_paisa=check.credits_paisa,
        came_in=CameIn(buyers_paisa=-balances[A.BUYER], promotion_paisa=-balances[A.PROMOTION]),
        is_now=IsNow(
            held_paisa=balances[A.ESCROW],
            sellers_paisa=balances[A.SELLER],
            commission_paisa=balances[A.PLATFORM],
            cod_paisa=balances[A.COD_COLLECTED],
        ),
        problem_orders=check.problem_orders,
        problems=[LedgerProblem.model_validate(problem) for problem in check.problems],
    )


def page(session: Session) -> LedgerPage:
    checks = books.latest(session, SHOWN_CHECKS)
    return LedgerPage(
        latest=_out(checks[0]) if checks else None,
        earlier=[EarlierCheck.model_validate(c, from_attributes=True) for c in checks[1:]],
    )


def check_now(session: Session) -> LedgerCheckOut:
    check = books.check(session)
    session.commit()
    return _out(check)


def problem_orders(session: Session) -> int:
    """At the last check; 0 before the first."""
    latest = books.latest(session, 1)
    return latest[0].problem_orders if latest else 0
