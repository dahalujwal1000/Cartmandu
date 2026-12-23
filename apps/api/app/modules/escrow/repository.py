"""Queries for checkouts, orders, events and ledger entries. Used only by escrow.service."""

import uuid
from collections.abc import Collection, Sequence
from datetime import date, datetime

from sqlalchemy import ColumnElement, Date, String, and_, case, cast, exists, func, or_, select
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
    RiskLevel,
)
from app.modules.users.service import matching_seller_ids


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


def _order_number() -> ColumnElement[str]:
    """The number people see ("CM-001001-1"), as SQL; needs Checkout joined."""
    digits = cast(Checkout.number, String)
    return func.concat(
        "CM-", func.lpad(digits, func.greatest(6, func.length(digits)), "0"), "-", Order.seq
    )


def _mobile(q: str) -> str:
    """A typed number as addresses store it: ten digits, without +977, spaces or Nepali digits."""
    return "".join(str(int(ch)) for ch in q if ch.isdecimal())[-10:]


def _named_like(q: str) -> ColumnElement[bool]:
    return Order.items.any(
        or_(
            OrderItem.name_en.icontains(q, autoescape=True),
            OrderItem.name_ne.icontains(q, autoescape=True),
        )
    )


def panel_orders(
    session: Session,
    *,
    seller_id: uuid.UUID | None = None,
    statuses: Sequence[OrderStatus] = (),
    q: str = "",
    oldest_first: bool = False,
    limit: int,
    offset: int,
) -> tuple[Sequence[Order], int]:
    """Orders for the seller panel (one seller, by number or product) or, without a seller, the
    admin panel (every order, also by shop and delivery phone)."""
    query = select(Order).join(Checkout, Checkout.id == Order.checkout_id)
    if seller_id is not None:
        query = query.where(Order.seller_id == seller_id)
    if statuses:
        query = query.where(Order.status.in_(statuses))
    if q:
        matches = [_order_number().icontains(q, autoescape=True), _named_like(q)]
        if seller_id is None:
            phone = Checkout.address_snapshot["phone"].astext
            matches += [Order.seller_id.in_(matching_seller_ids(q)), phone == _mobile(q)]
        query = query.where(or_(*matches))
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    # Work to do starts with the soonest last day to send it (ADR 0041). An order without one is
    # older than that rule and has waited longest.
    order = (
        (Order.ship_by.asc().nulls_first(), Checkout.number)
        if oldest_first
        else (Checkout.number.desc(),)
    )
    rows = session.scalars(query.order_by(*order, Order.seq).limit(limit).offset(offset)).all()
    return rows, total


def to_send_until(
    session: Session, statuses: Collection[OrderStatus], day: date, seller_id: uuid.UUID | None
) -> Sequence[uuid.UUID]:
    query = select(Order.id).where(Order.status.in_(statuses), Order.ship_by <= day)
    if seller_id is not None:
        query = query.where(Order.seller_id == seller_id)
    return session.scalars(query.order_by(Order.ship_by, Order.created_at)).all()


def refunded_between(session: Session, since: datetime, until: datetime) -> Sequence[Order]:
    query = select(Order).where(
        Order.status == OrderStatus.REFUNDED, Order.updated_at.between(since, until)
    )
    return session.scalars(query.order_by(Order.updated_at)).all()


def list_orders(
    session: Session,
    *,
    buyer_id: uuid.UUID | None = None,
    guest_token_hash: str | None = None,
    checkout_id: uuid.UUID | None = None,
    q: str = "",
    status: OrderStatus | None = None,
    active_first: bool = False,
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
    if status is not None:
        query = query.where(Order.status == status)
    if q:
        query = query.where(
            or_(
                _order_number().icontains(q, autoescape=True),
                Order.seller_id.in_(matching_seller_ids(q)),
                _named_like(q),
            )
        )
    if active_first:
        query = query.order_by(
            case(
                (Order.status == OrderStatus.DELIVERED_AWAITING_OTP, 0),
                (
                    Order.status.in_(
                        [
                            OrderStatus.PAYMENT_PENDING,
                            OrderStatus.PAID_HELD,
                            OrderStatus.COD_PENDING,
                            OrderStatus.SHIPPED,
                        ]
                    ),
                    1,
                ),
                else_=2,
            )
        )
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


def units_ordered(session: Session, since: datetime, limit: int) -> list[tuple[str, int]]:
    """(product slug, units) most ordered since `since`, leaving out cancelled and refunded
    orders: what "popular" means for recommendations."""
    units = func.sum(OrderItem.quantity)
    rows = session.execute(
        select(OrderItem.product_slug, units)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.created_at >= since,
            Order.status.not_in((OrderStatus.CANCELLED, OrderStatus.REFUNDED)),
        )
        .group_by(OrderItem.product_slug)
        .order_by(units.desc(), OrderItem.product_slug)
        .limit(limit)
    ).all()
    return [(slug, int(n)) for slug, n in rows]


def units_by_offer_and_day(
    session: Session, since: datetime, tz: str, seller_id: uuid.UUID | None = None
) -> list[tuple[uuid.UUID, date, int]]:
    """(offer, local day the order was placed, units) since `since`, leaving out cancelled and
    refunded orders: demand, as the forecaster counts it."""
    day = cast(func.timezone(tz, Order.created_at), Date)
    query = (
        select(OrderItem.offer_id, day, func.sum(OrderItem.quantity))
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.created_at >= since,
            Order.status.not_in((OrderStatus.CANCELLED, OrderStatus.REFUNDED)),
        )
        .group_by(OrderItem.offer_id, day)
    )
    if seller_id is not None:
        query = query.where(Order.seller_id == seller_id)
    return [(o, d, int(n)) for o, d, n in session.execute(query).all()]


def seller_status_counts(session: Session, seller_id: uuid.UUID) -> dict[OrderStatus, int]:
    rows = session.execute(
        select(Order.status, func.count())
        .where(Order.seller_id == seller_id)
        .group_by(Order.status)
    ).all()
    return {status: int(n) for status, n in rows}


def marketplace_activity(
    session: Session, since: datetime, tz: str
) -> dict[date, tuple[int, int, int]]:
    """Orders by placement date, gross sales by confirmation date, across all shops."""
    placed_day = cast(func.timezone(tz, Order.created_at), Date)
    sale_day = cast(func.timezone(tz, Order.completed_at), Date)
    placed = {
        day: int(n)
        for day, n in session.execute(
            select(placed_day, func.count()).where(Order.created_at >= since).group_by(placed_day)
        )
    }
    sales = {
        day: (int(n), int(total))
        for day, n, total in session.execute(
            select(
                sale_day, func.count(), func.sum(Order.subtotal_paisa + Order.delivery_fee_paisa)
            )
            .where(_counts_as_sale(), Order.completed_at >= since)
            .group_by(sale_day)
        )
    }
    return {
        day: (placed.get(day, 0), *sales.get(day, (0, 0))) for day in placed.keys() | sales.keys()
    }


def seller_sales_by_day(
    session: Session, seller_id: uuid.UUID, since: datetime, tz: str
) -> list[tuple[date, int, int]]:
    """(local day, orders, gross paisa) for sales completed since `since`."""
    day = cast(func.timezone(tz, Order.completed_at), Date)
    rows = session.execute(
        # Gross before any coupon: Cartmandu pays the discount, not the seller (ADR 0015).
        select(day, func.count(), func.sum(Order.subtotal_paisa + Order.delivery_fee_paisa))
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


# --- Admin panel queues (read only; ADR 0011) -----------------------------------------------


def _queue(
    statuses: Sequence[OrderStatus],
    risky: Sequence[OrderStatus],
    seller_id: uuid.UUID | None = None,
) -> ColumnElement[bool]:
    """Orders in `statuses`, plus high-risk orders in `risky`; optionally one seller's only."""
    conditions: list[ColumnElement[bool]] = [Order.status.in_(statuses)]
    if risky:
        conditions.append(and_(Order.risk_level == RiskLevel.HIGH, Order.status.in_(risky)))
    where = or_(*conditions)
    return and_(where, Order.seller_id == seller_id) if seller_id is not None else where


def admin_queue(
    session: Session,
    *,
    statuses: Sequence[OrderStatus],
    risky: Sequence[OrderStatus] = (),
    seller_id: uuid.UUID | None = None,
    limit: int,
    offset: int,
) -> tuple[Sequence[Order], int]:
    """Orders waiting for a decision, longest waiting first (updated_at moves with the status)."""
    where = _queue(statuses, risky, seller_id)
    total = session.scalar(select(func.count()).select_from(Order).where(where)) or 0
    rows = session.scalars(
        select(Order).where(where).order_by(Order.updated_at, Order.id).limit(limit).offset(offset)
    ).all()
    return rows, total


def admin_queue_count(
    session: Session, *, statuses: Sequence[OrderStatus], risky: Sequence[OrderStatus] = ()
) -> int:
    where = _queue(statuses, risky)
    return session.scalar(select(func.count()).select_from(Order).where(where)) or 0


def latest_events_into(
    session: Session, order_ids: Sequence[uuid.UUID], status: OrderStatus
) -> dict[uuid.UUID, OrderEvent]:
    """The newest event that moved each order into `status`."""
    if not order_ids:
        return {}
    events = session.scalars(
        select(OrderEvent)
        .where(OrderEvent.order_id.in_(order_ids), OrderEvent.to_status == status)
        .order_by(OrderEvent.created_at)
    ).all()
    return {e.order_id: e for e in events}  # later rows overwrite earlier ones


def held_by_order(session: Session, order_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    """The escrow balance of each order."""
    if not order_ids:
        return {}
    rows = session.execute(
        select(LedgerEntry.order_id, func.sum(_signed()))
        .where(LedgerEntry.order_id.in_(order_ids), LedgerEntry.account == LedgerAccount.ESCROW)
        .group_by(LedgerEntry.order_id)
    ).all()
    return {order_id: int(total) for order_id, total in rows}


def has_completed_item(
    session: Session, buyer_id: uuid.UUID, offer_ids: Sequence[uuid.UUID]
) -> bool:
    if not offer_ids:
        return False
    found = session.scalar(
        select(OrderItem.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.buyer_id == buyer_id,
            Order.status == OrderStatus.COMPLETED,
            OrderItem.offer_id.in_(offer_ids),
        )
        .limit(1)
    )
    return found is not None


def latest_completed_item(
    session: Session, buyer_id: uuid.UUID, offer_ids: Sequence[uuid.UUID]
) -> tuple[uuid.UUID, datetime | None] | None:
    """(seller, completed at) of the buyer's latest completed order holding one of the offers."""
    if not offer_ids:
        return None
    row = session.execute(
        select(Order.seller_id, Order.completed_at)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .where(
            Order.buyer_id == buyer_id,
            Order.status == OrderStatus.COMPLETED,
            OrderItem.offer_id.in_(offer_ids),
        )
        .order_by(Order.completed_at.desc().nulls_last())
        .limit(1)
    ).first()
    return (row[0], row[1]) if row is not None else None


def _live_checkout() -> ColumnElement[bool]:
    """The checkout has an order that was not cancelled before payment."""
    return exists(
        select(Order.id).where(
            Order.checkout_id == Checkout.id, Order.status != OrderStatus.CANCELLED
        )
    )


def _shopper(buyer_id: uuid.UUID | None, phone: str) -> ColumnElement[bool]:
    by_phone = Checkout.address_snapshot["phone"].astext == phone
    return or_(Checkout.buyer_id == buyer_id, by_phone) if buyer_id else by_phone


def coupon_uses(
    session: Session, coupon_id: uuid.UUID, *, buyer_id: uuid.UUID | None, phone: str
) -> tuple[int, int]:
    mine = case((_shopper(buyer_id, phone), 1), else_=0)
    total, by_shopper = session.execute(
        select(func.count(), func.coalesce(func.sum(mine), 0)).where(
            Checkout.coupon_id == coupon_id, _live_checkout()
        )
    ).one()
    return int(total), int(by_shopper)


def coupon_use_counts(session: Session, coupon_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not coupon_ids:
        return {}
    rows = session.execute(
        select(Checkout.coupon_id, func.count())
        .where(Checkout.coupon_id.in_(coupon_ids), _live_checkout())
        .group_by(Checkout.coupon_id)
    ).all()
    return {cid: int(n) for cid, n in rows if cid is not None}


def delivery_history(
    session: Session, *, buyer_id: uuid.UUID | None, phone: str
) -> tuple[int, int]:
    failed_once = exists().where(
        OrderEvent.order_id == Order.id, OrderEvent.to_status == OrderStatus.FAILED_DELIVERY
    )
    completed, failed = session.execute(
        select(
            func.count().filter(Order.status == OrderStatus.COMPLETED),
            func.count().filter(failed_once),
        )
        .select_from(Order)
        .join(Checkout, Order.checkout_id == Checkout.id)
        .where(_shopper(buyer_id, phone))
    ).one()
    return int(completed), int(failed)


def has_prior_order(session: Session, *, buyer_id: uuid.UUID | None, phone: str) -> bool:
    found = session.scalar(
        select(Checkout.id).where(_shopper(buyer_id, phone), _live_checkout()).limit(1)
    )
    return found is not None
