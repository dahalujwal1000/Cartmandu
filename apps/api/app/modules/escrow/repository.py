"""Queries for checkouts, orders, events and ledger entries. Used only by escrow.service."""

import uuid
from collections.abc import Sequence

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.modules.escrow.models import (
    Checkout,
    Direction,
    LedgerAccount,
    LedgerEntry,
    Order,
    OrderEvent,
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
