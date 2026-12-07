"""The seller's own orders, and handing a parcel to a rider."""

import uuid

from sqlalchemy.orm import Session

from app.modules.delivery import service as delivery_service
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Order, OrderStatus
from app.modules.orders import service as orders_service
from app.modules.sellers.schemas import SellerOrder, SellerOrderList

S = OrderStatus
MAX_ATTEMPTS = 3  # docs/state-machines.md T16


def _attempts(session: Session, order: Order) -> int:
    task = delivery_service.latest_task(session, order.id)
    return task.attempt_no if task else 0


def _view(session: Session, order: Order) -> SellerOrder:
    attempts = _attempts(session, order)
    can_ship = order.status in (S.PAID_HELD, S.COD_PENDING) or (
        order.status is S.FAILED_DELIVERY and attempts < MAX_ATTEMPTS
    )
    return SellerOrder(
        id=order.id,
        number=order.number,
        placed_at=order.created_at,
        status=order.status.value,
        payment_method=order.payment_method.value,
        total_paisa=order.total_paisa,
        deliver_to_district=str(order.checkout.address_snapshot.get("district", "")),
        items=[orders_service.item_response(i) for i in order.items],
        can_ship=can_ship,
        delivery_attempts=attempts,
    )


def list_orders(session: Session, seller_id: uuid.UUID, *, limit: int = 50) -> SellerOrderList:
    orders = escrow_service.list_orders(session, seller_id=seller_id, limit=limit)
    return SellerOrderList(items=[_view(session, o) for o in orders])


def ship(
    session: Session,
    seller_id: uuid.UUID,
    order_id: uuid.UUID,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> SellerOrder:
    order = escrow_service.get_order(session, order_id)
    if order is None or order.seller_id != seller_id:
        raise escrow_service.OrderNotFoundError()  # never reveal other sellers' orders
    order = delivery_service.ship(
        session,
        order_id,
        actor=Actor(ActorRole.SELLER, seller_id),
        idempotency_key=f"{seller_id}:{idempotency_key}",
        request_id=request_id,
    )
    return _view(session, order)
