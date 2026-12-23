"""Buyer-facing order views and cancelling. State changes are delegated to escrow.service."""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, NotFoundError
from app.modules.cart import service as cart_service
from app.modules.cart.schemas import MAX_QUANTITY
from app.modules.catalog import service as catalog_service
from app.modules.checkout.schemas import AddressSnapshot, PaymentRedirect
from app.modules.delivery import codes as delivery_codes
from app.modules.delivery import service as delivery_service
from app.modules.escrow import deadlines
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import (
    ActorRole,
    Checkout,
    LedgerAccount,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMethod,
)
from app.modules.orders import paying
from app.modules.orders.models import IssueKind, OrderIssue
from app.modules.orders.schemas import (
    BuyAgainLine,
    BuyAgainMiss,
    BuyAgainResult,
    DeliveryCode,
    GiftSlip,
    GiftSlipItem,
    IssueRequest,
    IssueResponse,
    OrderDetail,
    OrderEventResponse,
    OrderItemResponse,
    OrderList,
    OrderSummary,
    PaymentDue,
    Receipt,
    RefundResponse,
    ReturnOutcome,
)
from app.modules.payments import service as payments_service
from app.modules.users import service as users_service

S = OrderStatus
PAGE = 20

# What "Cancel order" means in each state a buyer may cancel from (state-machines.md section 4).
_CANCEL_TARGET = {
    S.PLACED: S.CANCELLED,  # T3
    S.PAYMENT_PENDING: S.CANCELLED,  # T6
    S.PAID_HELD: S.REFUNDED,  # T8
}


def owns_checkout(shopper: cart_service.Shopper, checkout: Checkout) -> bool:
    if shopper.user_id is not None:
        return checkout.buyer_id == shopper.user_id
    if shopper.guest_token:
        return checkout.guest_token_hash == cart_service.hash_token(shopper.guest_token)
    return False


def _owned_order(session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID) -> Order:
    order = escrow_service.get_order(session, order_id)
    if order is None or not owns_checkout(shopper, order.checkout):
        raise escrow_service.OrderNotFoundError()  # 404 either way: never confirm it exists
    return order


def list_orders(
    session: Session,
    shopper: cart_service.Shopper,
    *,
    cursor: str | None = None,
    checkout_id: uuid.UUID | None = None,
    q: str = "",
    status: OrderStatus | None = None,
    active_first: bool = False,
) -> OrderList:
    offset = catalog_service.decode_cursor(cursor)
    rows = escrow_service.list_orders(
        session,
        buyer_id=shopper.user_id,
        guest_token_hash=(
            cart_service.hash_token(shopper.guest_token)
            if shopper.user_id is None and shopper.guest_token
            else None
        ),
        checkout_id=checkout_id,
        q=q,
        status=status,
        active_first=active_first,
        limit=PAGE + 1,
        offset=offset,
    )
    page = list(rows[:PAGE])
    names, dues = _seller_names(session, page), paying.dues(session, page)
    return OrderList(
        items=[summary(o, names, dues) for o in page],
        next_cursor=catalog_service.encode_cursor(offset + PAGE) if len(rows) > PAGE else None,
    )


def get_order(session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID) -> OrderDetail:
    order = _owned_order(session, shopper, order_id)
    return detail(session, order)


def open_delivery_code(
    session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID
) -> DeliveryCode:
    order = _owned_order(session, shopper, order_id)
    opened = delivery_codes.open_code(session, order.id)
    return DeliveryCode(code=opened.code, expires_at=opened.expires_at)


def pay(session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID) -> PaymentRedirect:
    return paying.pay(session, _owned_order(session, shopper, order_id))


def cancel(
    session: Session,
    shopper: cart_service.Shopper,
    order_id: uuid.UUID,
    *,
    idempotency_key: str,
    reason: str | None = None,
    request_id: str | None = None,
) -> OrderDetail:
    order = _owned_order(session, shopper, order_id)
    target = _cancel_target(session, order)
    escrow_service.transition(
        session,
        order.id,
        target,
        actor=escrow_service.Actor(ActorRole.BUYER, order.buyer_id),
        idempotency_key=f"buyer-cancel:{idempotency_key}",
        reason=reason,
        request_id=request_id,
    )
    session.refresh(order)
    if order.status is S.REFUNDED:
        # Escrow has returned the money in the ledger; send it back through the gateway too.
        payments_service.refund_order(session, order)
    return detail(session, order)


def _cancel_target(session: Session, order: Order) -> OrderStatus:
    if order.status is S.COD_PENDING:
        return unsent_target(session, order)
    # Anything else (e.g. already shipped) goes to escrow as CANCELLED, which rejects it as illegal.
    return _CANCEL_TARGET.get(order.status, S.CANCELLED)


def unsent_target(session: Session, order: Order) -> OrderStatus:
    """How an order ends that its seller does not send (again): T8, T10b or T17 when money is
    held for it, T10 or T18 when none is."""
    held = escrow_service.balances(session, order.id)[LedgerAccount.ESCROW]
    return S.REFUNDED if held > 0 else S.CANCELLED


def can_cancel(order: Order) -> bool:
    return order.status in (*_CANCEL_TARGET, S.COD_PENDING)


# --- After delivery: returns and problem reports (ADR 0022) --------------------------------------


class OrderNotFinishedError(ConflictError):
    code = "order_not_finished"
    title = "Buy again works once an order is delivered, cancelled or refunded."


class IssueExistsError(ConflictError):
    code = "issue_exists"
    title = "You have already sent this for this order"


_ISSUE_TARGET = {IssueKind.RETURN: S.RETURN_REQUESTED, IssueKind.PROBLEM: S.DISPUTED}


def request_return(
    session: Session,
    shopper: cart_service.Shopper,
    order_id: uuid.UUID,
    data: IssueRequest,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> OrderDetail:
    """T19: the seller arranges collection and decides once the item is back."""
    return _open_issue(
        session, shopper, order_id, IssueKind.RETURN, data, idempotency_key, request_id
    )


def report_problem(
    session: Session,
    shopper: cart_service.Shopper,
    order_id: uuid.UUID,
    data: IssueRequest,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> OrderDetail:
    """T20: straight to an admin dispute."""
    return _open_issue(
        session, shopper, order_id, IssueKind.PROBLEM, data, idempotency_key, request_id
    )


def _open_issue(
    session: Session,
    shopper: cart_service.Shopper,
    order_id: uuid.UUID,
    kind: IssueKind,
    data: IssueRequest,
    idempotency_key: str,
    request_id: str | None,
) -> OrderDetail:
    order = _owned_order(session, shopper, order_id)
    target = _ISSUE_TARGET[kind]
    if _issue(session, order.id, kind) is not None:
        if order.status is target:
            return detail(session, order)  # the same request again: nothing new
        raise IssueExistsError()
    escrow_service.transition(
        session,
        order.id,
        target,
        actor=escrow_service.Actor(ActorRole.BUYER, order.buyer_id),
        idempotency_key=f"buyer-{kind.value}:{idempotency_key}",
        reason=data.reason.value,
        request_id=request_id,
        commit=False,
    )
    session.add(OrderIssue(order_id=order.id, kind=kind, reason=data.reason, details=data.details))
    session.commit()
    session.refresh(order)
    return detail(session, order)


def _issue(session: Session, order_id: uuid.UUID, kind: IssueKind) -> OrderIssue | None:
    return session.scalar(
        select(OrderIssue).where(OrderIssue.order_id == order_id, OrderIssue.kind == kind)
    )


def issues_for(
    session: Session, order_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[OrderIssue]]:
    found: dict[uuid.UUID, list[OrderIssue]] = defaultdict(list)
    if order_ids:
        rows = session.scalars(
            select(OrderIssue)
            .where(OrderIssue.order_id.in_(order_ids))
            .order_by(OrderIssue.created_at)
        )
        for row in rows:
            found[row.order_id].append(row)
    return found


def issue_response(issue: OrderIssue) -> IssueResponse:
    return IssueResponse(
        kind=issue.kind, reason=issue.reason, details=issue.details, created_at=issue.created_at
    )


def decide_return(
    session: Session,
    order_id: uuid.UUID,
    outcome: ReturnOutcome,
    *,
    actor: escrow_service.Actor,
    reason: str | None,
    idempotency_key: str,
    request_id: str | None = None,
    commit: bool = True,
) -> Order:
    """A seller's or admin's decision on a return: refund (T21, the item is back), reject (T22)
    or escalate to an admin dispute (T23, sellers only). With commit, also sends any refund."""
    target, facts = {
        "refund": (S.REFUNDED, escrow_service.Facts(item_received=True)),
        "reject": (S.COMPLETED, None),
        "escalate": (S.DISPUTED, None),
    }[outcome]
    order = escrow_service.transition(
        session,
        order_id,
        target,
        actor=actor,
        idempotency_key=idempotency_key,
        reason=reason,
        facts=facts,
        request_id=request_id,
        commit=commit,
    )
    if commit:
        session.refresh(order)
        send_refund(session, order)
    return order


def send_refund(session: Session, order: Order) -> None:
    """Send back through the gateway what escrow returned (prepaid total or COD deposit). Safe to
    repeat: the payments service makes at most one refund per order."""
    if order.status is S.REFUNDED:
        payments_service.refund_order(session, order)


def _return_until(order: Order) -> datetime | None:
    if order.status is not S.COMPLETED or order.completed_at is None:
        return None
    return order.completed_at + timedelta(days=get_settings().return_window_days)


def _cash_refund(order: Order) -> int:
    """The part of a COD order paid at the door: handed back in cash at collection."""
    if (
        order.status is S.REFUNDED
        and order.payment_method is PaymentMethod.COD
        and order.completed_at is not None
    ):
        return order.total_paisa - order.deposit_paisa
    return 0


# --- Shaping responses -------------------------------------------------------------------------


def _seller_names(session: Session, orders: Sequence[Order]) -> dict[uuid.UUID, str]:
    sellers = users_service.get_seller_summaries(session, list({o.seller_id for o in orders}))
    return {sid: s.business_name for sid, s in sellers.items()}


def item_response(item: OrderItem) -> OrderItemResponse:
    return OrderItemResponse.model_validate(
        {
            "id": item.id,
            "product_slug": item.product_slug,
            "name_en": item.name_en,
            "name_ne": item.name_ne,
            "image": item.image,
            "variant_attributes": item.variant_attributes,
            "unit_price_paisa": item.unit_price_paisa,
            "quantity": item.quantity,
            "line_total_paisa": item.line_total_paisa,
        }
    )


def summary(
    order: Order, seller_names: dict[uuid.UUID, str], dues: dict[uuid.UUID, PaymentDue]
) -> OrderSummary:
    return OrderSummary(
        id=order.id,
        number=order.number,
        checkout_id=order.checkout_id,
        placed_at=order.created_at,
        status=order.status,
        payment_method=order.payment_method,
        seller_id=order.seller_id,
        seller_name=seller_names.get(order.seller_id, ""),
        item_count=sum(i.quantity for i in order.items),
        total_paisa=order.total_paisa,
        first_item=item_response(order.items[0]) if order.items else None,
        payment_due=dues.get(order.id),
    )


def detail(session: Session, order: Order) -> OrderDetail:
    base = summary(order, _seller_names(session, [order]), paying.dues(session, [order]))
    return OrderDetail(
        **base.model_dump(),
        delivery_code_expires_at=delivery_service.code_expiry(session, order.id)
        if order.status == OrderStatus.DELIVERED_AWAITING_OTP
        else None,
        delivery_code_on_page=delivery_codes.on_order_page(),
        items=[item_response(i) for i in order.items],
        subtotal_paisa=order.subtotal_paisa,
        delivery_fee_paisa=order.delivery_fee_paisa,
        discount_paisa=order.discount_paisa,
        deposit_paisa=order.deposit_paisa,
        ships_from_district=order.ships_from_district,
        earliest_date=order.earliest_date,
        latest_date=order.latest_date,
        ship_by=deadlines.still_to_send(order),
        address=AddressSnapshot.model_validate(order.checkout.address_snapshot),
        events=[
            OrderEventResponse(
                status=e.to_status, at=e.created_at, by=e.actor_role, reason=e.reason
            )
            for e in order.events
        ],
        can_cancel=can_cancel(order),
        refund=_refund(session, order),
        **_after_delivery(session, order),
        is_gift=order.is_gift,
        gift_message=order.gift_message,
    )


def _after_delivery(session: Session, order: Order) -> dict[str, object]:
    issues = issues_for(session, [order.id]).get(order.id, [])
    kinds = {i.kind for i in issues}
    until = _return_until(order)
    open_window = until is not None and datetime.now(UTC) <= until
    return {
        "return_until": until if open_window else None,
        "can_return": open_window and IssueKind.RETURN not in kinds,
        "can_report": open_window and IssueKind.PROBLEM not in kinds,
        "issues": [issue_response(i) for i in issues],
        "cash_refund_paisa": _cash_refund(order),
    }


def _refund(session: Session, order: Order) -> RefundResponse | None:
    state = payments_service.refund_state(session, order)
    if state is None:
        return None
    return RefundResponse(state=state.state, amount_paisa=state.amount_paisa, method=state.method)


# --- Receipts (M8) ---------------------------------------------------------------------------

VAT_PERCENT = 13


def vat_included(total_paisa: int) -> int:
    """The VAT inside a VAT-inclusive price: total x 13 / 113, rounded half up to the paisa."""
    return (2 * total_paisa * VAT_PERCENT + 100 + VAT_PERCENT) // (2 * (100 + VAT_PERCENT))


def receipt(session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID) -> Receipt:
    order = _owned_order(session, shopper, order_id)
    seller = users_service.get_seller_summaries(session, [order.seller_id]).get(order.seller_id)
    address = order.checkout.address_snapshot
    registered = bool(seller and seller.vat_registered)
    return Receipt(
        number=order.number,
        placed_at=order.created_at,
        status=order.status,
        payment_method=order.payment_method,
        seller_name=seller.business_name if seller else "Unknown seller",
        seller_pan=seller.pan_vat_number if seller else "",
        seller_vat_registered=registered,
        ships_from_district=order.ships_from_district,
        buyer_name=str(address.get("recipient_name", "")),
        deliver_to=", ".join(
            str(address[k]) for k in ("municipality", "district") if address.get(k)
        ),
        items=[item_response(i) for i in order.items],
        subtotal_paisa=order.subtotal_paisa,
        delivery_fee_paisa=order.delivery_fee_paisa,
        discount_paisa=order.discount_paisa,
        total_paisa=order.total_paisa,
        vat_included_paisa=vat_included(order.total_paisa) if registered else None,
        is_gift=order.is_gift,
        gift_message=order.gift_message,
    )


class NotAGiftError(NotFoundError):
    code = "not_a_gift"
    title = "This order is not a gift, so it has no gift slip."


def gift_slip(session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID) -> GiftSlip:
    """The slip a buyer prints for a gift (N4): the message and the items, never a price."""
    order = _owned_order(session, shopper, order_id)
    if not order.is_gift:
        raise NotAGiftError()
    seller = users_service.get_seller_summaries(session, [order.seller_id]).get(order.seller_id)
    return GiftSlip(
        number=order.number,
        placed_at=order.created_at,
        seller_name=seller.business_name if seller else "",
        recipient_name=str(order.checkout.address_snapshot.get("recipient_name", "")),
        gift_message=order.gift_message,
        items=[
            GiftSlipItem(
                name_en=i.name_en,
                name_ne=i.name_ne,
                variant_attributes=i.variant_attributes,
                quantity=i.quantity,
            )
            for i in order.items
        ],
    )


# --- Buy again (Nepal roadmap N2) ---------------------------------------------------------------

FINISHED = (OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.REFUNDED)


def buy_again(
    session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID
) -> tuple[BuyAgainResult, str | None]:
    """Put a finished order's items back in the cart at today's offer, never the old price.

    The same seller's offer is preferred while it is on sale and in stock; otherwise the
    cheapest in-stock offer for the same variant. Quantities are capped at what is available.
    """
    order = _owned_order(session, shopper, order_id)
    if order.status not in FINISHED:
        raise OrderNotFinishedError()
    in_cart = {
        i.offer_id: i.quantity for g in cart_service.view(session, shopper).groups for i in g.items
    }
    infos = catalog_service.get_offer_infos(session, [i.offer_id for i in order.items])
    added: list[BuyAgainLine] = []
    missed: list[BuyAgainMiss] = []
    new_token: str | None = None

    for item in order.items:
        names = {
            "product_slug": item.product_slug,
            "name_en": item.name_en,
            "name_ne": item.name_ne,
        }
        info = infos.get(item.offer_id)
        if info is None or not info.purchasable or info.stock == 0:
            info = catalog_service.replacement_offer(session, item.offer_id) or info
        if info is None:
            missed.append(BuyAgainMiss(**names, reason="removed"))
            continue
        if not info.purchasable:
            missed.append(BuyAgainMiss(**names, reason="no_seller"))
            continue
        already = in_cart.get(info.offer_id, 0)
        quantity = min(item.quantity, info.stock - already, MAX_QUANTITY - already)
        if quantity <= 0:
            missed.append(BuyAgainMiss(**names, reason="out_of_stock"))
            continue
        try:
            _, token = cart_service.add_item(session, shopper, info.offer_id, quantity)
        except cart_service.CartFullError:
            missed.append(BuyAgainMiss(**names, reason="cart_full"))
            continue
        new_token = new_token or token
        in_cart[info.offer_id] = already + quantity
        added.append(BuyAgainLine(**names, quantity=quantity))

    if new_token:  # a guest's new cart: read it back through its token
        shopper = cart_service.Shopper(user_id=shopper.user_id, guest_token=new_token)
    cart = cart_service.view(session, shopper)
    return BuyAgainResult(added=added, unavailable=missed, cart=cart), new_token
