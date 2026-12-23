"""Returns and disputes of one seller: what buyers sent back or reported, and the shop's say in it
(ADR 0022, 0042). Every query is scoped to the signed-in seller."""

import uuid
from collections.abc import Sequence

from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Order, OrderStatus
from app.modules.media.schemas import MediaOut
from app.modules.orders import after_delivery, issues
from app.modules.sellers.schemas import (
    DisputeAnswer,
    ReturnDecision,
    SellerOrder,
    SellerReturn,
    SellerReturnPage,
)
from app.modules.sellers.service import ORDER_PAGE_SIZE, order_view

S = OrderStatus


def list_returns(session: Session, seller_id: uuid.UUID, *, offset: int = 0) -> SellerReturnPage:
    """Return requests on my orders, longest waiting first."""
    rows = escrow_service.return_requests(
        session, seller_id=seller_id, limit=ORDER_PAGE_SIZE, offset=offset
    )
    return _page(session, *rows, S.RETURN_REQUESTED, offset)


def list_disputes(session: Session, seller_id: uuid.UUID, *, offset: int = 0) -> SellerReturnPage:
    """My orders that Cartmandu is deciding. I can tell my side of each once."""
    rows = escrow_service.disputed_orders(
        session, seller_id=seller_id, limit=ORDER_PAGE_SIZE, offset=offset
    )
    return _page(session, *rows, S.DISPUTED, offset)


def _page(
    session: Session, orders: Sequence[Order], total: int, status: OrderStatus, offset: int
) -> SellerReturnPage:
    end = offset + len(orders)
    return SellerReturnPage(
        items=_views(session, orders, status),
        total=total,
        next_offset=end if orders and end < total else None,
    )


def _views(session: Session, orders: Sequence[Order], status: OrderStatus) -> list[SellerReturn]:
    """Orders with what the buyer last said about them and when they entered `status`."""
    ids = [o.id for o in orders]
    said = issues.of_orders(session, ids)
    entered = escrow_service.latest_events_into(session, ids, status)
    views = []
    for order in orders:
        about = said.get(order.id, [])
        event = entered.get(order.id)
        views.append(
            SellerReturn(
                **order_view(session, order).model_dump(),
                requested_at=event.created_at if event else order.updated_at,
                issue=issues.response(about[-1], order.status) if about else None,
            )
        )
    return views


def _my_order(session: Session, seller_id: uuid.UUID, order_id: uuid.UUID) -> Order:
    order = escrow_service.get_order(session, order_id)
    if order is None or order.seller_id != seller_id:
        raise escrow_service.OrderNotFoundError()  # never reveal other sellers' orders
    return order


def decide_return(
    session: Session,
    seller_id: uuid.UUID,
    order_id: uuid.UUID,
    body: ReturnDecision,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> SellerOrder:
    order = _my_order(session, seller_id, order_id)
    if body.decision == "accept":
        after_delivery.accept_return(session, order, body.note or "")
        return order_view(session, order)
    order = after_delivery.decide_return(
        session,
        order_id,
        body.decision,
        actor=Actor(ActorRole.SELLER, seller_id),
        reason=body.note,
        idempotency_key=f"seller-return:{order_id}:{idempotency_key}",
        request_id=request_id,
    )
    return order_view(session, order)


def add_photo(
    session: Session, seller_id: uuid.UUID, order_id: uuid.UUID, data: bytes, kind: str
) -> MediaOut:
    return after_delivery.add_shop_photo(
        session, _my_order(session, seller_id, order_id), data, kind
    )


def answer(
    session: Session, seller_id: uuid.UUID, order_id: uuid.UUID, body: DisputeAnswer
) -> SellerReturn:
    order = _my_order(session, seller_id, order_id)
    after_delivery.answer_dispute(session, order, body.text, body.photo_ids)
    return _views(session, [order], S.DISPUTED)[0]
