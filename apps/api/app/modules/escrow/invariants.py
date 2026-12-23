"""What must be true of one order's money (ADR 0002, ADR 0006). Pure functions, so that one order
and the whole shop are checked by the same rules."""

import enum
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from app.modules.escrow import ledger
from app.modules.escrow.ledger import Leg
from app.modules.escrow.models import LedgerAccount, OrderStatus

A = LedgerAccount
S = OrderStatus


class Broken(enum.StrEnum):
    UNBALANCED = "unbalanced"
    ESCROW_LEFT = "escrow_left"
    TOTAL_NOT_HELD = "total_not_held"
    DEPOSIT_NOT_HELD = "deposit_not_held"
    CANCELLED_WITH_MONEY = "cancelled_with_money"
    ACCOUNT_NEGATIVE = "account_negative"
    CASH_NOT_PAID_OUT = "cash_not_paid_out"
    BUYER_OVERPAID = "buyer_overpaid"
    PROMOTION_WRONG = "promotion_wrong"


@dataclass(frozen=True)
class Problem:
    code: Broken
    text: str


@dataclass(frozen=True)
class OrderMoney:
    """What the order itself says about its money."""

    status: OrderStatus
    total_paisa: int
    deposit_paisa: int
    discount_paisa: int


def problems(order: OrderMoney, postings: Mapping[uuid.UUID, Iterable[Leg]]) -> list[Problem]:
    """Empty means the order's money is consistent."""
    found = [
        Problem(Broken.UNBALANCED, f"posting {posting_id} does not balance")
        for posting_id, legs in postings.items()
        if not ledger.is_balanced(legs)
    ]
    balances = ledger.balances(leg for legs in postings.values() for leg in legs)
    if order.status is S.CANCELLED and postings:
        found.append(Problem(Broken.CANCELLED_WITH_MONEY, "a cancelled order has ledger entries"))
    return [
        *found,
        *_held(order, balances[A.ESCROW]),
        *_accounts(balances),
        *_promotion(order, -balances[A.PROMOTION]),
    ]


def _held(order: OrderMoney, held: int) -> list[Problem]:
    if order.status in (S.COMPLETED, S.REFUNDED, S.CANCELLED) and held != 0:
        return [Problem(Broken.ESCROW_LEFT, f"escrow holds {held} in {order.status}")]
    if order.status is S.PAID_HELD and held != order.total_paisa:
        text = "escrow does not hold the order total in PAID_HELD"
        return [Problem(Broken.TOTAL_NOT_HELD, text)]
    if order.status is S.COD_PENDING and held != order.deposit_paisa:
        text = "escrow does not hold the deposit in COD_PENDING"
        return [Problem(Broken.DEPOSIT_NOT_HELD, text)]
    return []


def _accounts(balances: Mapping[LedgerAccount, int]) -> list[Problem]:
    found = [
        Problem(Broken.ACCOUNT_NEGATIVE, f"{account} is negative")
        for account in (A.ESCROW, A.PLATFORM)
        if balances[account] < 0
    ]
    if balances[A.COD_COLLECTED] != 0:
        text = "cash on delivery was collected but not paid out"
        found.append(Problem(Broken.CASH_NOT_PAID_OUT, text))
    if balances[A.BUYER] > 0:
        text = "the buyer got back more than they paid"
        found.append(Problem(Broken.BUYER_OVERPAID, text))
    return found


def _promotion(order: OrderMoney, paid: int) -> list[Problem]:
    """Promotion pays the order's discount: never more, and all of it once the order is done."""
    texts = []
    if paid < 0:
        texts.append("promotion is positive")
    if paid > order.discount_paisa:
        texts.append("promotion paid more than the order's discount")
    if order.status is S.COMPLETED and paid != order.discount_paisa:
        texts.append("a completed order's discount was not paid by promotion")
    return [Problem(Broken.PROMOTION_WRONG, text) for text in texts]
