"""Buyer-facing order views and cancelling. State changes are delegated to escrow.service."""

import uuid
from collections.abc import Sequence

from sqlalchemy.orm import Session

from app.modules.cart import service as cart_service
from app.modules.catalog import service as catalog_service
from app.modules.checkout.schemas import AddressSnapshot
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import (
    ActorRole,
    Checkout,
    LedgerAccount,
    Order,
    OrderItem,
    OrderStatus,
)
from app.modules.orders.schemas import (
    OrderDetail,
    OrderEventResponse,
    OrderItemResponse,
    OrderList,
    OrderSummary,
    RefundResponse,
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
        limit=PAGE + 1,
        offset=offset,
    )
    page = list(rows[:PAGE])
    names = _seller_names(session, page)
    return OrderList(
        items=[summary(o, names) for o in page],
        next_cursor=catalog_service.encode_cursor(offset + PAGE) if len(rows) > PAGE else None,
    )


def get_order(session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID) -> OrderDetail:
    order = _owned_order(session, shopper, order_id)
    return detail(session, order)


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
    if order.status is S.COD_PENDING:  # T10 when nothing is held, T10b when a deposit is
        held = escrow_service.balances(session, order.id)
        return S.REFUNDED if held[LedgerAccount.ESCROW] > 0 else S.CANCELLED
    # Anything else (e.g. already shipped) goes to escrow as CANCELLED, which rejects it as illegal.
    return _CANCEL_TARGET.get(order.status, S.CANCELLED)


def can_cancel(order: Order) -> bool:
    return order.status in (*_CANCEL_TARGET, S.COD_PENDING)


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


def summary(order: Order, seller_names: dict[uuid.UUID, str]) -> OrderSummary:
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
    )


def detail(session: Session, order: Order) -> OrderDetail:
    base = summary(order, _seller_names(session, [order]))
    return OrderDetail(
        **base.model_dump(),
        items=[item_response(i) for i in order.items],
        subtotal_paisa=order.subtotal_paisa,
        delivery_fee_paisa=order.delivery_fee_paisa,
        discount_paisa=order.discount_paisa,
        deposit_paisa=order.deposit_paisa,
        ships_from_district=order.ships_from_district,
        earliest_date=order.earliest_date,
        latest_date=order.latest_date,
        address=AddressSnapshot.model_validate(order.checkout.address_snapshot),
        events=[
            OrderEventResponse(
                status=e.to_status, at=e.created_at, by=e.actor_role, reason=e.reason
            )
            for e in order.events
        ],
        can_cancel=can_cancel(order),
        refund=_refund(session, order),
    )


def _refund(session: Session, order: Order) -> RefundResponse | None:
    state = payments_service.refund_state(session, order)
    if state is None:
        return None
    return RefundResponse(state=state.state, amount_paisa=state.amount_paisa, method=state.method)
