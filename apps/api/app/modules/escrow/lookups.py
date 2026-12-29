"""Finding orders for people who are not signed in as their buyer (ADR 0045, ADR 0046)."""

import re
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.core.phone import parse_mobile
from app.modules.escrow.models import Checkout, Order, OrderItem, OrderStatus

# "CM-001001-1" as people type it: small letters, spaces, no "CM", Nepali digits.
_NUMBER = re.compile(r"(?:CM)?[\s-]*(\d{1,12})[\s-]+(\d{1,3})", re.IGNORECASE)
_NOT_BOUGHT = (OrderStatus.PAYMENT_PENDING, OrderStatus.CANCELLED, OrderStatus.REFUNDED)


def parse_number(text: str) -> tuple[int, int] | None:
    """The checkout's number and the parcel's, or None if it is no order number."""
    match = _NUMBER.fullmatch(text.strip())
    return (int(match[1]), int(match[2])) if match else None


def guest_has_orders(session: Session, token_hash: str) -> bool:
    """Whether the key of a guest's device opens an order, and must not be thrown away."""
    placed = select(Checkout.id).where(Checkout.guest_token_hash == token_hash)
    return bool(session.scalar(select(placed.exists())))


def guest_order(session: Session, number: str, phone: str) -> Order | None:
    """An order placed without an account, by its number and the phone in its address."""
    parsed = parse_number(number)
    if parsed is None:
        return None
    return session.scalar(
        select(Order)
        .join(Checkout, Checkout.id == Order.checkout_id)
        .where(
            Checkout.number == parsed[0],
            Order.seq == parsed[1],
            Checkout.guest_token_hash.is_not(None),
            Checkout.address_snapshot["phone"].astext == parse_mobile(phone),
        )
    )


def bought_with(
    session: Session, slug: str, since: datetime, *, buyers: int, limit: int = 10
) -> list[str]:
    """Slugs of what at least `buyers` people ordered in one go with this product, the most often
    first, leaving out unpaid, cancelled and refunded orders."""
    this, other = aliased(OrderItem), aliased(OrderItem)
    order, beside = aliased(Order), aliased(Order)
    people = func.count(Checkout.buyer_id.distinct())
    return list(
        session.scalars(
            select(other.product_slug)
            .select_from(this)
            .join(order, order.id == this.order_id)
            .join(Checkout, Checkout.id == order.checkout_id)
            .join(beside, beside.checkout_id == Checkout.id)
            .join(other, other.order_id == beside.id)
            .where(
                this.product_slug == slug,
                other.product_slug != slug,
                order.created_at >= since,
                order.status.not_in(_NOT_BOUGHT),
                beside.status.not_in(_NOT_BOUGHT),
            )
            .group_by(other.product_slug)
            .having(people >= buyers)
            .order_by(people.desc(), other.product_slug)
            .limit(limit)
        )
    )
