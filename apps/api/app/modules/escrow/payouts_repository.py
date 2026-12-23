"""The ledger as one seller sees it. Used only by escrow.payouts."""

import uuid
from datetime import datetime

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.modules.escrow.models import Direction, LedgerAccount, LedgerEntry, Order, OrderStatus
from app.modules.escrow.repository import signed_paisa


def totals(session: Session, seller_id: uuid.UUID) -> dict[tuple[LedgerAccount, Direction], int]:
    """Sum of entries per account and direction over all of this seller's orders."""
    rows = session.execute(
        select(LedgerEntry.account, LedgerEntry.direction, func.sum(LedgerEntry.amount_paisa))
        .join(Order, Order.id == LedgerEntry.order_id)
        .where(Order.seller_id == seller_id)
        .group_by(LedgerEntry.account, LedgerEntry.direction)
    ).all()
    return {(account, direction): int(total) for account, direction, total in rows}


def postings(
    session: Session, seller_id: uuid.UUID, *, limit: int, offset: int
) -> tuple[list[tuple[uuid.UUID, datetime, uuid.UUID, str, int, int]], int]:
    """Postings that moved money to or from the seller, newest first, and how many there are:
    (posting id, time, order id, reason, seller's change, platform's change)."""
    seller_change = func.sum(
        case((LedgerEntry.account == LedgerAccount.SELLER, signed_paisa()), else_=0)
    )
    platform_change = func.sum(
        case((LedgerEntry.account == LedgerAccount.PLATFORM, signed_paisa()), else_=0)
    )
    touches_seller = func.bool_or(LedgerEntry.account == LedgerAccount.SELLER)
    grouped = (
        select(
            LedgerEntry.posting_id,
            func.min(LedgerEntry.created_at).label("at"),
            LedgerEntry.order_id,
            func.min(LedgerEntry.reason),
            seller_change,
            platform_change,
        )
        .join(Order, Order.id == LedgerEntry.order_id)
        .where(Order.seller_id == seller_id)
        .group_by(LedgerEntry.posting_id, LedgerEntry.order_id)
        .having(touches_seller)
    )
    total = session.scalar(select(func.count()).select_from(grouped.subquery())) or 0
    rows = session.execute(
        grouped.order_by(func.min(LedgerEntry.created_at).desc(), LedgerEntry.posting_id)
        .limit(limit)
        .offset(offset)
    ).all()
    return [(p, at, o, reason, int(s), int(pl)) for p, at, o, reason, s, pl in rows], total


def may_go_back(
    session: Session, seller_id: uuid.UUID, *, completed_since: datetime
) -> list[tuple[uuid.UUID, OrderStatus, datetime | None, int]]:
    """Orders whose money the seller has while a return or dispute is open, or may still be opened
    because they were completed at or after `completed_since`: (order id, status, completed at,
    paisa on the seller's account)."""
    paisa = func.sum(signed_paisa())
    undecided = Order.status.in_((OrderStatus.RETURN_REQUESTED, OrderStatus.DISPUTED))
    in_window = and_(Order.status == OrderStatus.COMPLETED, Order.completed_at >= completed_since)
    rows = session.execute(
        select(Order.id, Order.status, Order.completed_at, paisa)
        .join(LedgerEntry, LedgerEntry.order_id == Order.id)
        .where(
            Order.seller_id == seller_id,
            LedgerEntry.account == LedgerAccount.SELLER,
            or_(undecided, in_window),
        )
        .group_by(Order.id)
        .having(paisa != 0)
    ).all()
    return [(order_id, status, at, int(amount)) for order_id, status, at, amount in rows]
