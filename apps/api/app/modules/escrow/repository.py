"""Queries for checkouts, orders, events and ledger entries. Used only by escrow.service."""

import uuid
from collections.abc import Sequence
from datetime import date, datetime

from sqlalchemy import ColumnElement, Date, and_, case, cast, func, select
from sqlalchemy.orm import Session

from app.modules.escrow.models import (
    Checkout,
    Direction,
    LedgerAccount,
    LedgerEntry,
    Order,
    OrderEvent,
    OrderItem,
    OrderStatus,
)


def lock_order(session: Session, order_id: uuid.UUID) -> Order | None:
    """SELECT ... FOR UPDATE, so two transitions on one order run one after the other."""
    return session.scalars(
        select(Order).where(Order.id == order_id).with_for_update(of=Order)
    ).first()


def get_order(session: Session, order_id: uuid.UUID) -> Order | None:
    return session.get(Order, order_id)


def find_event(session: Session, order_id: uuid.UUID, key: str) -> OrderEvent | None:
    return session.scalars(
        select(OrderEvent).where(OrderEvent.order_id == order_id, OrderEvent.idempotency_key == key)
    ).first()


def get_checkout_by_key(session: Session, key: str) -> Checkout | None:
    return session.scalars(select(Checkout).where(Checkout.idempotency_key == key)).first()


def get_checkout(session: Session, checkout_id: uuid.UUID) -> Checkout | None:
    return session.get(Checkout, checkout_id)


def balances(session: Session, order_id: uuid.UUID) -> dict[LedgerAccount, int]:
    signed = func.sum(
        case(
            (LedgerEntry.direction == Direction.CREDIT, LedgerEntry.amount_paisa),
            else_=-LedgerEntry.amount_paisa,
        )
    )
    rows = session.execute(
        select(LedgerEntry.account, signed)
        .where(LedgerEntry.order_id == order_id)
        .group_by(LedgerEntry.account)
    ).all()
    result = dict.fromkeys(LedgerAccount, 0)
    for account, total in rows:
        result[account] = int(total)
    return result


def entries(session: Session, order_id: uuid.UUID) -> Sequence[LedgerEntry]:
    return session.scalars(
        select(LedgerEntry)
        .where(LedgerEntry.order_id == order_id)
        .order_by(LedgerEntry.created_at, LedgerEntry.id)
    ).all()


def list_orders(
    session: Session,
    *,
    buyer_id: uuid.UUID | None = None,
    guest_token_hash: str | None = None,
    checkout_id: uuid.UUID | None = None,
    seller_id: uuid.UUID | None = None,
    limit: int,
    offset: int,
) -> Sequence[Order]:
    query = select(Order).join(Checkout, Checkout.id == Order.checkout_id)
    if seller_id is not None:
        query = query.where(Order.seller_id == seller_id)
    elif buyer_id is not None:
        query = query.where(Order.buyer_id == buyer_id)
    elif guest_token_hash is not None:
        query = query.where(Checkout.guest_token_hash == guest_token_hash)
    else:
        return []
    if checkout_id is not None:
        query = query.where(Order.checkout_id == checkout_id)
    return session.scalars(
        query.order_by(Checkout.number.desc(), Order.seq).limit(limit).offset(offset)
    ).all()


# --- Seller panel figures (read only) ------------------------------------------------------


def _signed() -> ColumnElement[int]:
    return case(
        (LedgerEntry.direction == Direction.CREDIT, LedgerEntry.amount_paisa),
        else_=-LedgerEntry.amount_paisa,
    )


def _counts_as_sale() -> ColumnElement[bool]:
    # Delivered and confirmed with the code; a later refund takes it back out.
    return and_(Order.completed_at.is_not(None), Order.status != OrderStatus.REFUNDED)


def seller_status_counts(session: Session, seller_id: uuid.UUID) -> dict[OrderStatus, int]:
    rows = session.execute(
        select(Order.status, func.count())
        .where(Order.seller_id == seller_id)
        .group_by(Order.status)
    ).all()
    return {status: int(n) for status, n in rows}


def seller_sales_by_day(
    session: Session, seller_id: uuid.UUID, since: datetime, tz: str
) -> list[tuple[date, int, int]]:
    """(local day, orders, gross paisa) for sales completed since `since`."""
    day = cast(func.timezone(tz, Order.completed_at), Date)
    rows = session.execute(
        select(day, func.count(), func.sum(Order.total_paisa))
        .where(Order.seller_id == seller_id, _counts_as_sale(), Order.completed_at >= since)
        .group_by(day)
    ).all()
    return [(d, int(n), int(total)) for d, n, total in rows]


def seller_top_items(
    session: Session, seller_id: uuid.UUID, since: datetime, limit: int
) -> list[tuple[str, str, int, int]]:
    """(product slug, name, units, gross paisa) of the best sellers completed since `since`."""
    units = func.sum(OrderItem.quantity)
    rows = session.execute(
        select(
            OrderItem.product_slug,
            func.max(OrderItem.name_en),
            units,
            func.sum(OrderItem.unit_price_paisa * OrderItem.quantity),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.seller_id == seller_id, _counts_as_sale(), Order.completed_at >= since)
        .group_by(OrderItem.product_slug)
        .order_by(units.desc(), OrderItem.product_slug)
        .limit(limit)
    ).all()
    return [(slug, name, int(n), int(gross)) for slug, name, n, gross in rows]


def seller_ledger_totals(
    session: Session, seller_id: uuid.UUID
) -> dict[tuple[LedgerAccount, Direction], int]:
    """Sum of entries per account and direction over all of this seller's orders."""
    rows = session.execute(
        select(LedgerEntry.account, LedgerEntry.direction, func.sum(LedgerEntry.amount_paisa))
        .join(Order, Order.id == LedgerEntry.order_id)
        .where(Order.seller_id == seller_id)
        .group_by(LedgerEntry.account, LedgerEntry.direction)
    ).all()
    return {(account, direction): int(total) for account, direction, total in rows}


def seller_postings(
    session: Session, seller_id: uuid.UUID, *, limit: int, offset: int
) -> tuple[list[tuple[uuid.UUID, datetime, uuid.UUID, str, int, int]], int]:
    """Postings that moved money to or from the seller, newest first, and how many there are:
    (posting id, time, order id, reason, seller's change, platform's change)."""
    seller_change = func.sum(
        case((LedgerEntry.account == LedgerAccount.SELLER, _signed()), else_=0)
    )
    platform_change = func.sum(
        case((LedgerEntry.account == LedgerAccount.PLATFORM, _signed()), else_=0)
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


def orders_by_ids(session: Session, order_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, Order]:
    if not order_ids:
        return {}
    return {o.id: o for o in session.scalars(select(Order).where(Order.id.in_(order_ids))).all()}
