"""The ONLY code that changes order state or writes ledger entries (docs/state-machines.md 5).

Every change goes through `transition`, which:
1. locks the order row (SELECT ... FOR UPDATE);
2. returns the order untouched if this idempotency key was already applied to it;
3. rejects anything not in the allow-list (409 `illegal_transition`), a role or person who may
   not make the move (403), and a failed guard (409 `transition_guard_failed`);
4. writes the ledger posting, the new state and an `order_events` row in one transaction.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, DomainError, NotFoundError, PermissionDeniedError
from app.modules.catalog import service as catalog_service
from app.modules.escrow import deadlines, ledger, machine, repository
from app.modules.escrow.ledger import Leg
from app.modules.escrow.models import (
    ActorRole,
    Checkout,
    Direction,
    LedgerAccount,
    LedgerEntry,
    Order,
    OrderEvent,
    OrderItem,
    OrderStatus,
    PaymentMethod,
    RiskLevel,
)
from app.modules.notifications import service as notifications_service

__all__ = [
    "SYSTEM",
    "Actor",
    "ActorRole",
    "Checkout",
    "CouponUses",
    "Facts",
    "GuardFailedError",
    "IllegalTransitionError",
    "LedgerAccount",
    "NewCheckout",
    "NewItem",
    "NewOrder",
    "Order",
    "OrderItem",
    "OrderNotFoundError",
    "OrderStatus",
    "PaymentMethod",
    "ReasonRequiredError",
    "RiskLevel",
    "SalesDay",
    "SellerMoney",
    "SellerPosting",
    "TopItem",
    "TransitionForbiddenError",
    "balances",
    "coupon_use_counts",
    "coupon_uses",
    "create_checkout",
    "daily_units_by_offer",
    "find_checkout",
    "get_checkout",
    "get_order",
    "has_completed_purchase",
    "has_prior_order",
    "invariant_violations",
    "latest_completed_purchase",
    "ledger_entries",
    "list_orders",
    "lock_order",
    "refunded_between",
    "seller_money",
    "seller_postings",
    "seller_sales",
    "seller_status_counts",
    "seller_top_items",
    "to_send_until",
    "transition",
    "units_ordered",
]

S = OrderStatus
A = LedgerAccount

# Cancelling or refunding before delivery puts the stock back on the shelf.
RESTOCK_ON = frozenset({"T3", "T6", "T8", "T10", "T10b", "T17", "T18"})
# The system may end these only once the seller's last day to send the order is over (ADR 0041).
NOT_SENT_IN_TIME = frozenset({"T8", "T10", "T10b"})
MAX_DELIVERY_ATTEMPTS = 3


class OrderNotFoundError(NotFoundError):
    code = "order_not_found"
    title = "Order not found"


class IllegalTransitionError(ConflictError):
    code = "illegal_transition"
    title = "This order cannot move to that state"


class TransitionForbiddenError(PermissionDeniedError):
    code = "transition_forbidden"
    title = "You cannot make this change to the order"


class GuardFailedError(ConflictError):
    code = "transition_guard_failed"
    title = "The order is not ready for this change"


class ReasonRequiredError(DomainError):
    code = "reason_required"
    title = "Give a reason for this change"


@dataclass(frozen=True)
class Actor:
    role: ActorRole
    user_id: uuid.UUID | None = None


SYSTEM = Actor(ActorRole.SYSTEM)


@dataclass(frozen=True)
class Facts:
    """Things another module has checked and vouches for when it asks for a transition."""

    payment_verified_paisa: int | None = None  # payments: amount confirmed by the gateway
    rider_id: uuid.UUID | None = None  # delivery: the rider assigned to this order
    otp_verified: bool = False  # delivery: the buyer's code matched
    cod_cash_collected: bool = False  # delivery: rider marked cash received
    delivery_attempts: int = 0  # delivery: attempts made so far
    item_received: bool = False  # returns: seller has the item back


# --- Creating orders ----------------------------------------------------------------------


@dataclass(frozen=True)
class NewItem:
    offer_id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    variant_attributes: dict[str, str]
    image: dict[str, Any] | None
    unit_price_paisa: int
    quantity: int


@dataclass(frozen=True)
class NewOrder:
    seller_id: uuid.UUID
    ships_from_district: str
    subtotal_paisa: int
    delivery_fee_paisa: int
    earliest_date: date
    latest_date: date
    items: list[NewItem]
    ship_by: date | None = None  # the seller's last day to send it (ADR 0041)
    risk_level: RiskLevel | None = None
    risk_fallback: bool = False
    risk_score: float | None = None
    risk_reasons: tuple[str, ...] = ()
    risk_model: str | None = None
    deposit_paisa: int = 0
    discount_paisa: int = 0  # this order's share of the coupon, paid by Cartmandu (ADR 0015)


@dataclass(frozen=True)
class NewCheckout:
    buyer_id: uuid.UUID
    guest_token_hash: str | None
    idempotency_key: str
    address: dict[str, Any]
    payment_method: PaymentMethod
    orders: list[NewOrder] = field(default_factory=list)
    coupon_id: uuid.UUID | None = None
    coupon_code: str | None = None
    gift: bool = False
    gift_message: str | None = None  # N4: only when gift is true


def find_checkout(session: Session, idempotency_key: str) -> Checkout | None:
    return repository.get_checkout_by_key(session, idempotency_key)


def get_checkout(session: Session, checkout_id: uuid.UUID) -> Checkout | None:
    return repository.get_checkout(session, checkout_id)


def create_checkout(
    session: Session, new: NewCheckout, *, request_id: str | None = None
) -> Checkout:
    """Create the checkout and its orders in PLACED, then route each one (T1 or T2).

    Does not commit: the caller commits together with the stock reservation and cart clearing.
    """
    subtotal = sum(o.subtotal_paisa for o in new.orders)
    delivery = sum(o.delivery_fee_paisa for o in new.orders)
    discount = sum(o.discount_paisa for o in new.orders)
    checkout = Checkout(
        buyer_id=new.buyer_id,
        guest_token_hash=new.guest_token_hash,
        idempotency_key=new.idempotency_key,
        address_snapshot=new.address,
        payment_method=new.payment_method,
        subtotal_paisa=subtotal,
        delivery_fee_paisa=delivery,
        discount_paisa=discount,
        total_paisa=subtotal + delivery - discount,
        coupon_id=new.coupon_id,
        coupon_code=new.coupon_code,
    )
    session.add(checkout)
    session.flush()

    buyer = Actor(ActorRole.BUYER, new.buyer_id)
    for seq, spec in enumerate(new.orders, start=1):
        order = Order(
            checkout_id=checkout.id,
            seq=seq,
            buyer_id=new.buyer_id,
            seller_id=spec.seller_id,
            status=S.PLACED,
            payment_method=new.payment_method,
            subtotal_paisa=spec.subtotal_paisa,
            delivery_fee_paisa=spec.delivery_fee_paisa,
            discount_paisa=spec.discount_paisa,
            total_paisa=spec.subtotal_paisa + spec.delivery_fee_paisa - spec.discount_paisa,
            deposit_paisa=spec.deposit_paisa,
            risk_level=spec.risk_level,
            risk_fallback=spec.risk_fallback,
            risk_score=spec.risk_score,
            risk_reasons=list(spec.risk_reasons) if spec.risk_model else None,
            risk_model=spec.risk_model,
            ships_from_district=spec.ships_from_district,
            earliest_date=spec.earliest_date,
            latest_date=spec.latest_date,
            ship_by=spec.ship_by,
            is_gift=new.gift,
            gift_message=new.gift_message if new.gift else None,
            items=[
                OrderItem(
                    offer_id=item.offer_id,
                    product_slug=item.product_slug,
                    name_en=item.name_en,
                    name_ne=item.name_ne,
                    variant_attributes=item.variant_attributes,
                    image=item.image,
                    unit_price_paisa=item.unit_price_paisa,
                    quantity=item.quantity,
                )
                for item in spec.items
            ],
        )
        session.add(order)
        session.flush()
        _record(session, order, None, None, buyer, None, request_id, f"placed:{order.id}")
        target = _route_target(order)
        transition(
            session,
            order.id,
            target,
            actor=SYSTEM,
            idempotency_key=f"route:{order.id}",
            request_id=request_id,
            commit=False,
        )
    session.refresh(checkout)
    return checkout


def _route_target(order: Order) -> OrderStatus:
    """T1 for prepaid or a high-risk COD deposit; T2 for COD at low or medium risk."""
    if order.payment_method.prepaid or order.risk_level is RiskLevel.HIGH:
        return S.PAYMENT_PENDING
    return S.COD_PENDING


# --- Transitions ---------------------------------------------------------------------------


def transition(
    session: Session,
    order_id: uuid.UUID,
    target: OrderStatus,
    *,
    actor: Actor,
    idempotency_key: str,
    reason: str | None = None,
    request_id: str | None = None,
    facts: Facts | None = None,
    now: datetime | None = None,
    commit: bool = True,
) -> Order:
    facts = facts or Facts()
    now = now or datetime.now(UTC)
    order = repository.lock_order(session, order_id)
    if order is None:
        raise OrderNotFoundError()
    if repository.find_event(session, order.id, idempotency_key) is not None:
        return order  # already applied: same result, nothing new written

    rule = machine.find(order.status, target)
    if rule is None:
        raise IllegalTransitionError(f"An order in {order.status} cannot move to {target}.")
    _check_actor(order, rule, actor, facts)
    reason = (reason or "").strip() or None
    if rule.needs_reason and reason is None:
        raise ReasonRequiredError()

    held = repository.balances(session, order.id)[A.ESCROW]
    _check_guard(order, rule, facts, held, now)
    too_early = rule.id in NOT_SENT_IN_TIME and not deadlines.is_over(order.ship_by, now)
    if actor.role is ActorRole.SYSTEM and too_early:
        raise GuardFailedError("The seller still has time to send this order.")

    source = order.status
    for key_suffix, posting_reason, legs in _postings(session, order, rule, held):
        _post(session, order, posting_reason, f"{idempotency_key}:{key_suffix}", legs)
    order.status = target
    if target is S.COMPLETED and order.completed_at is None:
        order.completed_at = now
    if target is S.FAILED_DELIVERY and order.ship_by is not None:
        order.ship_by = deadlines.after_failed_delivery(now)
    if rule.id in RESTOCK_ON:
        catalog_service.release_stock(session, {i.offer_id: i.quantity for i in order.items})
    _record(session, order, rule.id, source, actor, reason, request_id, idempotency_key)
    notifications_service.order_changed(
        session,
        notifications_service.OrderChange(
            transition=rule.id,
            order_id=order.id,
            number=order.number,
            buyer_id=order.buyer_id,
            seller_id=order.seller_id,
            actor_id=actor.user_id,
            actor_role=actor.role.value,
        ),
    )
    session.flush()
    if commit:
        session.commit()
    return order


def _check_actor(order: Order, rule: machine.Transition, actor: Actor, facts: Facts) -> None:
    if actor.role not in rule.actors:
        raise TransitionForbiddenError()
    owner = {
        ActorRole.BUYER: order.buyer_id,
        ActorRole.SELLER: order.seller_id,
        ActorRole.RIDER: facts.rider_id,
    }
    if actor.role in owner and (actor.user_id is None or actor.user_id != owner[actor.role]):
        raise TransitionForbiddenError()


def _check_guard(
    order: Order, rule: machine.Transition, facts: Facts, held: int, now: datetime
) -> None:
    settings = get_settings()

    def need(condition: bool, detail: str) -> None:
        if not condition:
            raise GuardFailedError(detail)

    match rule.id:
        case "T1":
            need(
                order.payment_method.prepaid or order.risk_level is RiskLevel.HIGH,
                "Only prepaid orders or high-risk COD orders wait for a payment.",
            )
        case "T2":
            need(
                not order.payment_method.prepaid and order.risk_level is not RiskLevel.HIGH,
                "Only low or medium risk COD orders skip the payment step.",
            )
        case "T4":
            need(order.payment_method.prepaid, "This order is not prepaid.")
            need(
                facts.payment_verified_paisa == order.total_paisa,
                "The verified payment does not match the order total.",
            )
        case "T5":
            need(
                not order.payment_method.prepaid and order.deposit_paisa > 0,
                "This order does not take a deposit.",
            )
            need(
                facts.payment_verified_paisa == order.deposit_paisa,
                "The verified deposit does not match.",
            )
        case "T7" | "T9":
            need(facts.rider_id is not None, "Assign a rider before shipping.")
        case "T10" | "T18":
            need(held == 0, "Money is held for this order; refund it instead.")
        case "T10b" | "T17":
            need(held > 0, "No money is held for this order.")
        case "T13":
            need(facts.otp_verified, "The delivery code has not been verified.")
            need(
                order.payment_method.prepaid or facts.cod_cash_collected,
                "Mark the cash as collected first.",
            )
        case "T16":
            need(
                facts.delivery_attempts < MAX_DELIVERY_ATTEMPTS,
                "This order has used all its delivery attempts.",
            )
        case "T19" | "T20":
            window = timedelta(days=settings.return_window_days)
            need(
                order.completed_at is not None and now <= order.completed_at + window,
                "The return window for this order has closed.",
            )
        case "T21":
            need(facts.item_received, "The returned item has not been received.")
        case "T25" if _cash_still_out(order):
            need(
                facts.cod_cash_collected,
                "Confirm the rider collected the cash before releasing a cash-on-delivery order.",
            )
        case _:
            pass


def _cash_still_out(order: Order) -> bool:
    """A COD order that never completed: the doorstep cash is not in the ledger yet."""
    return not order.payment_method.prepaid and order.completed_at is None


def _promotion_due(session: Session, order: Order) -> int:
    """The coupon share Cartmandu still owes this order's payout (ADR 0015): once, on release."""
    if order.discount_paisa == 0:
        return 0
    funded = -repository.balances(session, order.id)[A.PROMOTION]
    return max(0, order.discount_paisa - funded)


def _postings(
    session: Session, order: Order, rule: machine.Transition, held: int
) -> list[tuple[str, str, list[Leg]]]:
    """The ledger postings a transition makes (ADR 0002 "Postings per event")."""
    bps = get_settings().platform_commission_bps
    match rule.id:
        case "T4":
            return [
                ("capture", "prepaid_captured", ledger.move(A.BUYER, A.ESCROW, order.total_paisa))
            ]
        case "T5":
            return [
                (
                    "deposit",
                    "cod_deposit_captured",
                    ledger.move(A.BUYER, A.ESCROW, order.deposit_paisa),
                )
            ]
        case "T13" if order.payment_method.prepaid:
            sources = {A.ESCROW: held, A.PROMOTION: _promotion_due(session, order)}
            return [("release", "escrow_released", ledger.release(sources, bps))]
        case "T13" | "T25" if rule.id == "T13" or _cash_still_out(order):
            # T25 on a COD order disputed at the door: the cash is recorded as T13 would have.
            cash = order.total_paisa - held
            sources = {
                A.COD_COLLECTED: cash,
                A.ESCROW: held,
                A.PROMOTION: _promotion_due(session, order),
            }
            return [
                ("cash", "cod_collected", ledger.move(A.BUYER, A.COD_COLLECTED, cash)),
                ("release", "escrow_released", ledger.release(sources, bps)),
            ]
        case "T8" | "T10b" | "T17":
            return [("refund", "refund", ledger.move(A.ESCROW, A.BUYER, held))]
        case "T24" if held > 0:
            return [("refund", "refund", ledger.move(A.ESCROW, A.BUYER, held))]
        case "T21" | "T24":
            # Seller and platform give back what they were paid. The buyer gets what they paid;
            # the coupon's share goes back to the promotion account, not to the buyer.
            paid = repository.balances(session, order.id)
            funded = -paid[A.PROMOTION]
            back = paid[A.SELLER] + paid[A.PLATFORM]
            legs = [
                Leg(A.SELLER, Direction.DEBIT, paid[A.SELLER]),
                Leg(A.PLATFORM, Direction.DEBIT, paid[A.PLATFORM]),
                Leg(A.BUYER, Direction.CREDIT, back - funded),
                Leg(A.PROMOTION, Direction.CREDIT, funded),
            ]
            return [("refund", "refund_after_completion", [g for g in legs if g.amount_paisa > 0])]
        case "T25":
            sources = {A.ESCROW: held, A.PROMOTION: _promotion_due(session, order)}
            return [("release", "escrow_released", ledger.release(sources, bps))]
        case _:
            return []


def _post(session: Session, order: Order, reason: str, key: str, legs: list[Leg]) -> None:
    if not legs:
        return
    if not ledger.is_balanced(legs):  # pragma: no cover - a programming error, never input
        raise AssertionError(f"unbalanced posting {reason}")
    posting_id = uuid.uuid4()
    for leg in ledger.consolidate(legs):
        session.add(
            LedgerEntry(
                order_id=order.id,
                posting_id=posting_id,
                account=leg.account,
                direction=leg.direction,
                amount_paisa=leg.amount_paisa,
                reason=reason,
                idempotency_key=key,
            )
        )
    session.flush()


def _record(
    session: Session,
    order: Order,
    transition_id: str | None,
    source: OrderStatus | None,
    actor: Actor,
    reason: str | None,
    request_id: str | None,
    key: str,
) -> None:
    session.add(
        OrderEvent(
            order_id=order.id,
            transition=transition_id,
            from_status=source,
            to_status=order.status,
            actor_id=actor.user_id,
            actor_role=actor.role,
            reason=reason,
            request_id=request_id,
            idempotency_key=key,
        )
    )


# --- Reading ---------------------------------------------------------------------------------


def get_order(session: Session, order_id: uuid.UUID) -> Order | None:
    return repository.get_order(session, order_id)


def lock_order(session: Session, order_id: uuid.UUID) -> Order | None:
    """Lock the order row for the rest of the transaction (callers that act before transition)."""
    return repository.lock_order(session, order_id)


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
    limit: int = 20,
    offset: int = 0,
) -> Sequence[Order]:
    return repository.list_orders(
        session,
        seller_id=seller_id,
        buyer_id=buyer_id,
        guest_token_hash=guest_token_hash,
        checkout_id=checkout_id,
        q=q,
        status=status,
        active_first=active_first,
        limit=limit,
        offset=offset,
    )


def to_send_until(
    session: Session, day: date, *, seller_id: uuid.UUID | None = None
) -> Sequence[uuid.UUID]:
    """Orders whose seller still has to send them, by `day` at the latest, soonest first."""
    return repository.to_send_until(session, deadlines.WITH_SELLER, day, seller_id)


def refunded_between(session: Session, since: datetime, until: datetime) -> Sequence[Order]:
    """Refunded orders that last changed in this time, for checking that the money left."""
    return repository.refunded_between(session, since, until)


def balances(session: Session, order_id: uuid.UUID) -> dict[LedgerAccount, int]:
    return repository.balances(session, order_id)


def ledger_entries(session: Session, order_id: uuid.UUID) -> Sequence[LedgerEntry]:
    return repository.entries(session, order_id)


def invariant_violations(session: Session, order_id: uuid.UUID) -> list[str]:
    """ADR 0002 invariants for one order. Empty means the order's money is consistent."""
    order = repository.get_order(session, order_id)
    if order is None:
        raise OrderNotFoundError()
    entries = repository.entries(session, order_id)
    problems: list[str] = []

    postings: dict[uuid.UUID, list[Leg]] = {}
    for entry in entries:
        postings.setdefault(entry.posting_id, []).append(
            Leg(entry.account, entry.direction, entry.amount_paisa)
        )
    for posting_id, legs in postings.items():
        if not ledger.is_balanced(legs):
            problems.append(f"posting {posting_id} does not balance")

    bal = ledger.balances(leg for legs in postings.values() for leg in legs)
    if order.status in (S.COMPLETED, S.REFUNDED, S.CANCELLED) and bal[A.ESCROW] != 0:
        problems.append(f"escrow holds {bal[A.ESCROW]} in {order.status}")
    if order.status is S.PAID_HELD and bal[A.ESCROW] != order.total_paisa:
        problems.append("escrow does not hold the order total in PAID_HELD")
    if order.status is S.COD_PENDING and bal[A.ESCROW] != order.deposit_paisa:
        problems.append("escrow does not hold the deposit in COD_PENDING")
    if order.status is S.CANCELLED and entries:
        problems.append("a cancelled order has ledger entries")
    for account in (A.ESCROW, A.PLATFORM):
        if bal[account] < 0:
            problems.append(f"{account} is negative")
    if bal[A.COD_COLLECTED] != 0:
        problems.append("cash on delivery was collected but not paid out")
    if bal[A.BUYER] > 0:
        problems.append("the buyer got back more than they paid")
    if bal[A.PROMOTION] > 0:
        problems.append("promotion is positive")
    if -bal[A.PROMOTION] > order.discount_paisa:
        problems.append("promotion paid more than the order's discount")
    if order.status is S.COMPLETED and -bal[A.PROMOTION] != order.discount_paisa:
        problems.append("a completed order's discount was not paid by promotion")
    return problems


# --- Seller panel figures (read only; ADR 0010) ----------------------------------------------

KATHMANDU_TZ = "Asia/Kathmandu"


@dataclass(frozen=True)
class SalesDay:
    day: date
    orders: int
    gross_paisa: int


@dataclass(frozen=True)
class TopItem:
    product_slug: str
    name_en: str
    units: int
    gross_paisa: int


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


def units_ordered(session: Session, since: datetime, limit: int = 200) -> dict[str, int]:
    return dict(repository.units_ordered(session, since, limit))


def daily_units_by_offer(
    session: Session, first: date, seller_id: uuid.UUID | None = None
) -> dict[uuid.UUID, dict[date, int]]:
    """Units ordered per offer per Kathmandu day from `first` on (cancelled and refunded orders
    left out), optionally for one seller."""
    since = datetime.combine(first, datetime.min.time(), tzinfo=catalog_service.KATHMANDU)
    out: dict[uuid.UUID, dict[date, int]] = {}
    for offer, day, units in repository.units_by_offer_and_day(
        session, since, KATHMANDU_TZ, seller_id
    ):
        out.setdefault(offer, {})[day] = units
    return out


def seller_status_counts(session: Session, seller_id: uuid.UUID) -> dict[OrderStatus, int]:
    counts = repository.seller_status_counts(session, seller_id)
    return {status: counts.get(status, 0) for status in OrderStatus}


def marketplace_activity(session: Session) -> list[tuple[date, int, int, int]]:
    """Last 30 Kathmandu days including days without orders."""
    zone = catalog_service.KATHMANDU
    first = datetime.now(zone).date() - timedelta(days=29)
    since = datetime.combine(first, datetime.min.time(), tzinfo=zone)
    counts = repository.marketplace_activity(session, since, KATHMANDU_TZ)
    days = (first + timedelta(days=i) for i in range(30))
    return [(day, *counts.get(day, (0, 0, 0))) for day in days]


def seller_sales(
    session: Session, seller_id: uuid.UUID, *, days: int = 30, today: date | None = None
) -> list[SalesDay]:
    """Completed sales per Kathmandu calendar day, oldest first, one entry for every day of the
    window (zero on days without a sale)."""
    zone = catalog_service.KATHMANDU
    last = today or datetime.now(zone).date()
    first = last - timedelta(days=days - 1)
    since = datetime.combine(first, datetime.min.time(), tzinfo=zone)
    found = {
        d: (n, gross)
        for d, n, gross in repository.seller_sales_by_day(session, seller_id, since, KATHMANDU_TZ)
    }
    window = [first + timedelta(days=i) for i in range(days)]
    return [SalesDay(d, *found.get(d, (0, 0))) for d in window]


def seller_top_items(
    session: Session,
    seller_id: uuid.UUID,
    *,
    days: int = 30,
    limit: int = 5,
    today: date | None = None,
) -> list[TopItem]:
    zone = catalog_service.KATHMANDU
    last = today or datetime.now(zone).date()
    since = datetime.combine(last - timedelta(days=days - 1), datetime.min.time(), tzinfo=zone)
    return [TopItem(*row) for row in repository.seller_top_items(session, seller_id, since, limit)]


def seller_money(session: Session, seller_id: uuid.UUID) -> SellerMoney:
    totals = repository.seller_ledger_totals(session, seller_id)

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


def seller_postings(
    session: Session, seller_id: uuid.UUID, *, limit: int = 50, offset: int = 0
) -> tuple[list[SellerPosting], int]:
    """Money released to the seller or taken back, newest first, and the total count."""
    rows, count = repository.seller_postings(session, seller_id, limit=limit, offset=offset)
    orders = repository.orders_by_ids(session, list({order_id for _, _, order_id, *_ in rows}))
    postings = [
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
    return postings, count


# --- Admin panel queues (read only; ADR 0011) -----------------------------------------------

DISPUTE_STATUSES = (S.DISPUTED,)
RETURN_STATUSES = (S.RETURN_REQUESTED,)
REVIEW_STATUSES = (S.FAILED_DELIVERY,)
# High-risk orders still on their way: shown to the admin, who may watch or cancel them.
RISKY_STATUSES = (S.PAYMENT_PENDING, S.COD_PENDING, S.SHIPPED, S.DELIVERED_AWAITING_OTP)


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
    """One seller's orders, or every order for an admin (no seller), with a search."""
    return repository.panel_orders(
        session,
        seller_id=seller_id,
        statuses=statuses,
        q=q.strip(),
        oldest_first=oldest_first,
        limit=limit,
        offset=offset,
    )


def disputed_orders(
    session: Session, *, seller_id: uuid.UUID | None = None, limit: int, offset: int
) -> tuple[Sequence[Order], int]:
    return repository.admin_queue(
        session, statuses=DISPUTE_STATUSES, seller_id=seller_id, limit=limit, offset=offset
    )


def return_requests(
    session: Session, *, seller_id: uuid.UUID | None = None, limit: int, offset: int
) -> tuple[Sequence[Order], int]:
    """Returns waiting for a decision, longest waiting first (ADR 0022)."""
    return repository.admin_queue(
        session, statuses=RETURN_STATUSES, seller_id=seller_id, limit=limit, offset=offset
    )


def open_return_count(session: Session) -> int:
    return repository.admin_queue_count(session, statuses=RETURN_STATUSES)


def orders_to_review(session: Session, *, limit: int, offset: int) -> tuple[Sequence[Order], int]:
    """Failed deliveries, and high-risk orders still on their way."""
    return repository.admin_queue(
        session, statuses=REVIEW_STATUSES, risky=RISKY_STATUSES, limit=limit, offset=offset
    )


def admin_queue_counts(session: Session) -> tuple[int, int]:
    """(disputes, orders to review)."""
    return (
        repository.admin_queue_count(session, statuses=DISPUTE_STATUSES),
        repository.admin_queue_count(session, statuses=REVIEW_STATUSES, risky=RISKY_STATUSES),
    )


def latest_events_into(
    session: Session, order_ids: Sequence[uuid.UUID], status: OrderStatus
) -> dict[uuid.UUID, OrderEvent]:
    return repository.latest_events_into(session, order_ids, status)


def held_by_order(session: Session, order_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    return repository.held_by_order(session, order_ids)


def commission_paisa(amount_paisa: int) -> int:
    """The platform's commission on a release of this amount."""
    return ledger.commission(amount_paisa, get_settings().platform_commission_bps)


@dataclass(frozen=True)
class CouponUses:
    total: int  # checkouts using the coupon that were not cancelled outright
    by_shopper: int  # of those, by this account or to this phone number


def coupon_uses(
    session: Session, coupon_id: uuid.UUID, *, buyer_id: uuid.UUID | None, phone: str
) -> CouponUses:
    """How often a coupon was used. A checkout whose every order was cancelled (payment failed
    or timed out) does not count, so the shopper can use the code again (ADR 0015)."""
    total, mine = repository.coupon_uses(session, coupon_id, buyer_id=buyer_id, phone=phone)
    return CouponUses(total=total, by_shopper=mine)


def coupon_use_counts(session: Session, coupon_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    return repository.coupon_use_counts(session, coupon_ids)


def has_prior_order(session: Session, *, buyer_id: uuid.UUID | None, phone: str) -> bool:
    """Whether this account or phone number already has an order that was not cancelled."""
    return repository.has_prior_order(session, buyer_id=buyer_id, phone=phone)


def delivery_history(
    session: Session, *, buyer_id: uuid.UUID | None, phone: str
) -> tuple[int, int]:
    """This account's or phone number's earlier orders: (completed, ever failed delivery)."""
    return repository.delivery_history(session, buyer_id=buyer_id, phone=phone)


def latest_completed_purchase(
    session: Session, buyer_id: uuid.UUID, offer_ids: Sequence[uuid.UUID]
) -> tuple[uuid.UUID, datetime | None] | None:
    """(seller, completed at) of the buyer's latest completed order with one of these offers."""
    return repository.latest_completed_item(session, buyer_id, offer_ids)


def has_completed_purchase(
    session: Session, buyer_id: uuid.UUID, offer_ids: Sequence[uuid.UUID]
) -> bool:
    """Whether the buyer received one of these offers in a completed order (verified purchase)."""
    return repository.has_completed_item(session, buyer_id, offer_ids)


# --- Account deletion (M4) ------------------------------------------------------------------

SETTLED = (OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.REFUNDED)


def open_order_count(
    session: Session, *, buyer_id: uuid.UUID | None = None, seller_id: uuid.UUID | None = None
) -> int:
    """Orders not yet completed, cancelled or refunded."""
    query = select(func.count()).select_from(Order).where(Order.status.not_in(SETTLED))
    if buyer_id is not None:
        query = query.where(Order.buyer_id == buyer_id)
    if seller_id is not None:
        query = query.where(Order.seller_id == seller_id)
    return int(session.scalar(query) or 0)


def scrub_buyer_addresses(session: Session, buyer_id: uuid.UUID, name: str) -> int:
    """Keep only the area of a deleted buyer's delivery addresses: the seller's records keep
    where an order went, not who received it or how to reach them. Does not commit."""
    checkouts = session.scalars(select(Checkout).where(Checkout.buyer_id == buyer_id)).all()
    for checkout in checkouts:
        old = checkout.address_snapshot or {}
        checkout.address_snapshot = {
            "recipient_name": name,
            **{k: old[k] for k in ("province", "district", "municipality") if k in old},
        }
    return len(checkouts)


# --- Shop pages (M5) -------------------------------------------------------------------------

# Money sent back before the buyer had the parcel (docs/state-machines.md).
REFUNDED_UNDELIVERED = ("T8", "T10b", "T17")


@dataclass(frozen=True)
class TrackRecord:
    completed_total: int  # all time
    orders_90d: int  # placed in the window, not ended by the buyer or an unpaid payment
    # Ended by the shop before the buyer had the parcel, or after failed deliveries. A paid order
    # ends as REFUNDED, one without held money as CANCELLED.
    seller_cancelled_90d: int
    completed_90d: int
    on_time_90d: int  # delivered by the promised latest date (Kathmandu time)


def seller_track_record(session: Session, seller_id: uuid.UUID, *, now: datetime) -> TrackRecord:
    since = now - timedelta(days=90)
    mine = Order.seller_id == seller_id
    completed_total = session.scalar(
        select(func.count()).select_from(Order).where(mine, Order.status == OrderStatus.COMPLETED)
    )
    ended = OrderEvent.to_status.in_((OrderStatus.CANCELLED, OrderStatus.REFUNDED))
    buyer_or_unpaid = (
        select(OrderEvent.order_id)
        .where(ended, or_(OrderEvent.actor_role == ActorRole.BUYER, OrderEvent.transition == "T6"))
        .scalar_subquery()
    )
    refunded_undelivered = (
        select(OrderEvent.order_id)
        .where(OrderEvent.transition.in_(REFUNDED_UNDELIVERED))
        .scalar_subquery()
    )
    window = and_(mine, Order.created_at >= since, Order.id.not_in(buyer_or_unpaid))
    orders_90d = session.scalar(select(func.count()).select_from(Order).where(window))
    cancelled = session.scalar(
        select(func.count())
        .select_from(Order)
        .where(
            window,
            or_(Order.status == OrderStatus.CANCELLED, Order.id.in_(refunded_undelivered)),
        )
    )
    done = and_(window, Order.completed_at.is_not(None))
    completed_90d = session.scalar(select(func.count()).select_from(Order).where(done))
    local_day = func.date(func.timezone("Asia/Kathmandu", Order.completed_at))
    on_time = session.scalar(
        select(func.count()).select_from(Order).where(done, local_day <= Order.latest_date)
    )
    return TrackRecord(
        completed_total=int(completed_total or 0),
        orders_90d=int(orders_90d or 0),
        seller_cancelled_90d=int(cancelled or 0),
        completed_90d=int(completed_90d or 0),
        on_time_90d=int(on_time or 0),
    )


# --- Seller analytics (Nepal roadmap N16) -------------------------------------------------------


@dataclass(frozen=True)
class SoldLine:
    order_id: uuid.UUID
    placed_at: datetime
    product_slug: str
    name_en: str
    quantity: int
    line_paisa: int
    returned: bool  # the buyer asked to return it (T19), whatever happened next


_NOT_SALES = (OrderStatus.PLACED, OrderStatus.PAYMENT_PENDING, OrderStatus.CANCELLED)


def seller_sold_lines(session: Session, seller_id: uuid.UUID, since: datetime) -> list[SoldLine]:
    """The seller's order lines placed since `since`, leaving out orders never paid or
    cancelled before shipping."""
    asked_return = (
        select(OrderEvent.id)
        .where(
            OrderEvent.order_id == Order.id,
            OrderEvent.to_status == OrderStatus.RETURN_REQUESTED,
        )
        .exists()
    )
    rows = session.execute(
        select(
            OrderItem.order_id,
            Order.created_at,
            OrderItem.product_slug,
            OrderItem.name_en,
            OrderItem.quantity,
            OrderItem.unit_price_paisa,
            or_(Order.status == OrderStatus.RETURN_REQUESTED, asked_return),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.seller_id == seller_id,
            Order.created_at >= since,
            Order.status.not_in(_NOT_SALES),
        )
    ).all()
    return [
        SoldLine(o, placed_at, slug, name, qty, qty * price, bool(returned))
        for o, placed_at, slug, name, qty, price, returned in rows
    ]
