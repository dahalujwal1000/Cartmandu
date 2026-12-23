"""A seller says that they cannot send an order (ADR 0041).

The buyer gets everything back at once instead of on the last day, reads why, and an item that is
gone is not sold again. It counts in the shop's cancellation rate, as an unsent order does.
"""

import uuid

from sqlalchemy.orm import Session

from app.core.errors import DomainError
from app.modules.catalog import service as catalog_service
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Order
from app.modules.orders import service as orders_service
from app.modules.sellers.schemas import CancelReason, SellerCancel, SellerOrder
from app.modules.sellers.service import order_view


class NotInOrderError(DomainError):
    code = "not_in_order"
    title = "Choose what is sold out from the items in this order"


def cancel(
    session: Session,
    seller_id: uuid.UUID,
    order_id: uuid.UUID,
    body: SellerCancel,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> SellerOrder:
    order = escrow_service.lock_order(session, order_id)
    if order is None or order.seller_id != seller_id:
        raise escrow_service.OrderNotFoundError()  # never reveal other sellers' orders
    sold_out = _offers_of(order, body.sold_out)
    escrow_service.transition(
        session,
        order.id,
        orders_service.unsent_target(session, order),
        actor=Actor(ActorRole.SELLER, seller_id),
        idempotency_key=f"seller-cancel:{order_id}:{idempotency_key}",
        reason=body.note if body.reason is CancelReason.OTHER else body.reason.value,
        request_id=request_id,
        commit=False,
    )
    catalog_service.mark_sold_out(session, sold_out)  # after escrow put this order's items back
    session.commit()
    session.refresh(order)
    orders_service.send_refund(session, order)
    return order_view(session, order)


def _offers_of(order: Order, item_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    offers = {item.id: item.offer_id for item in order.items}
    if not set(item_ids) <= offers.keys():
        raise NotInOrderError()
    return {offers[item_id] for item_id in item_ids}
