"""The buyer's (or guest's) orders: list, detail with timeline, cancel."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import CurrentShopper
from app.modules.orders import service
from app.modules.orders.schemas import CancelRequest, OrderDetail, OrderList

router = APIRouter(prefix="/orders", tags=["orders"])
orders_limiter = RateLimiter("orders", limit=60, window_seconds=60)
LIMITED = [Depends(orders_limiter.dependency())]


@router.get("", dependencies=LIMITED, summary="Orders placed by this buyer or on this device")
def list_orders(
    shopper: CurrentShopper,
    session: DbSession,
    cursor: str | None = None,
    checkout_id: Annotated[uuid.UUID | None, Query()] = None,
) -> OrderList:
    return service.list_orders(session, shopper, cursor=cursor, checkout_id=checkout_id)


@router.get("/{order_id}", dependencies=LIMITED, summary="One order with its tracking timeline")
def get_order(order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> OrderDetail:
    return service.get_order(session, shopper, order_id)


@router.post(
    "/{order_id}/cancel",
    dependencies=LIMITED,
    summary="Cancel before shipping; refunds anything held in escrow",
)
def cancel_order(
    order_id: uuid.UUID,
    shopper: CurrentShopper,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
    payload: CancelRequest | None = None,
) -> OrderDetail:
    return service.cancel(
        session,
        shopper,
        order_id,
        idempotency_key=idempotency_key,
        reason=payload.reason if payload else None,
        request_id=request.state.request_id,
    )
