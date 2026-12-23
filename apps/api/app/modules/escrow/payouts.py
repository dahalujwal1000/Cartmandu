"""What a seller has earned, what a buyer can still get back of it, and what Cartmandu holds
(ADR 0010, point 8). Read only, from the ledger.

The ledger pays the seller when the delivery is confirmed and takes the money back with a refund.
As long as a buyer can still ask for one, that money is "on hold": it counts as earned, but is not
ready to be paid out.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Literal

from sqlalchemy.orm import Session

from app.modules.escrow import deadlines, payouts_repository, repository
from app.modules.escrow.models import Direction, LedgerAccount, OrderStatus

OnHold = Literal["return_window", "return_open", "dispute_open"]


@dataclass(frozen=True)
class SellerMoney:
    """Where a seller's money stands, from the ledger (ADR 0002 accounts)."""

    released_paisa: int  # credited to the seller when deliveries were confirmed
    clawed_back_paisa: int  # taken back by refunds after completion
    commission_paisa: int  # the platform's share, net of commission refunded
    held_paisa: int  # still in escrow for this seller's orders

    @property
    def balance_paisa(self) -> int:
        """The seller account's balance: owed to the seller (negative if refunds exceed it)."""
        return self.released_paisa - self.clawed_back_paisa


@dataclass(frozen=True)
class SellerPosting:
    at: datetime
    order_id: uuid.UUID
    order_number: str
    reason: str
    net_paisa: int  # to (or from, when negative) the seller
    commission_paisa: int

    @property
    def gross_paisa(self) -> int:
        return self.net_paisa + self.commission_paisa


@dataclass(frozen=True)
class Hold:
    """An order whose money the seller has, but may have to give back."""

    order_id: uuid.UUID
    paisa: int
    why: OnHold
    free_on: date | None  # Kathmandu; none until the return or dispute is decided


def money(session: Session, seller_id: uuid.UUID) -> SellerMoney:
    totals = payouts_repository.totals(session, seller_id)

    def total(account: LedgerAccount, direction: Direction) -> int:
        return totals.get((account, direction), 0)

    return SellerMoney(
        released_paisa=total(LedgerAccount.SELLER, Direction.CREDIT),
        clawed_back_paisa=total(LedgerAccount.SELLER, Direction.DEBIT),
        commission_paisa=total(LedgerAccount.PLATFORM, Direction.CREDIT)
        - total(LedgerAccount.PLATFORM, Direction.DEBIT),
        held_paisa=total(LedgerAccount.ESCROW, Direction.CREDIT)
        - total(LedgerAccount.ESCROW, Direction.DEBIT),
    )


def postings(
    session: Session, seller_id: uuid.UUID, *, limit: int = 50, offset: int = 0
) -> tuple[list[SellerPosting], int]:
    """Money released to the seller or taken back, newest first, and the total count."""
    rows, count = payouts_repository.postings(session, seller_id, limit=limit, offset=offset)
    orders = repository.orders_by_ids(session, list({order_id for _, _, order_id, *_ in rows}))
    found = [
        SellerPosting(
            at=at,
            order_id=order_id,
            order_number=orders[order_id].number,
            reason=reason,
            net_paisa=net,
            commission_paisa=commission,
        )
        for _, at, order_id, reason, net, commission in rows
    ]
    return found, count


def on_hold(session: Session, seller_id: uuid.UUID, now: datetime | None = None) -> list[Hold]:
    since = (now or datetime.now(UTC)) - deadlines.return_window()
    return [
        Hold(order_id, paisa, *_why(status, completed_at))
        for order_id, status, completed_at, paisa in payouts_repository.may_go_back(
            session, seller_id, completed_since=since
        )
    ]


def _why(status: OrderStatus, completed_at: datetime | None) -> tuple[OnHold, date | None]:
    if status is OrderStatus.RETURN_REQUESTED:
        return "return_open", None
    if status is OrderStatus.DISPUTED or completed_at is None:
        return "dispute_open", None
    return "return_window", deadlines.day_of(deadlines.return_window_ends(completed_at))
