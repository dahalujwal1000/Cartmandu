"""The whole ledger, order by order. Used only by escrow.books."""

import uuid
from collections.abc import Iterator
from itertools import groupby
from typing import NamedTuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.escrow.models import (
    Checkout,
    Direction,
    LedgerAccount,
    LedgerCheck,
    LedgerEntry,
    Order,
    OrderStatus,
)

BATCH = 1000


class Row(NamedTuple):
    """An order with one of its ledger entries; without an entry when it has none."""

    order_id: uuid.UUID
    checkout_number: int
    seq: int
    status: OrderStatus
    total_paisa: int
    deposit_paisa: int
    discount_paisa: int
    posting_id: uuid.UUID | None
    account: LedgerAccount | None
    direction: Direction | None
    amount_paisa: int | None


def orders_with_entries(session: Session) -> Iterator[list[Row]]:
    """In one statement, so an order that changes during the check is seen before or after it,
    never half; and in batches, so a large ledger does not have to fit in memory."""
    rows = session.execute(
        select(
            Order.id,
            Checkout.number,
            Order.seq,
            Order.status,
            Order.total_paisa,
            Order.deposit_paisa,
            Order.discount_paisa,
            LedgerEntry.posting_id,
            LedgerEntry.account,
            LedgerEntry.direction,
            LedgerEntry.amount_paisa,
        )
        .join(Checkout, Checkout.id == Order.checkout_id)
        .outerjoin(LedgerEntry, LedgerEntry.order_id == Order.id)
        .order_by(Order.id, LedgerEntry.created_at, LedgerEntry.id),
        execution_options={"yield_per": BATCH},
    )
    for _, group in groupby(map(Row._make, rows), key=lambda row: row.order_id):
        yield list(group)


def latest(session: Session, limit: int) -> list[LedgerCheck]:
    return list(
        session.scalars(select(LedgerCheck).order_by(LedgerCheck.checked_at.desc()).limit(limit))
    )
