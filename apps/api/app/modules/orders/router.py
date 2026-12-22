"""The buyer's (or guest's) orders: list, detail with timeline, cancel."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, Response

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.cookies import set_cart_cookie
from app.modules.auth.dependencies import CurrentShopper
from app.modules.checkout.schemas import PaymentRedirect
from app.modules.escrow.service import OrderStatus
from app.modules.orders import service
from app.modules.orders.schemas import (
    BuyAgainResult,
    CancelRequest,
    DeliveryCode,
    GiftSlip,
    IssueRequest,
    OrderDetail,
    OrderList,
    Receipt,
)

router = APIRouter(prefix="/orders", tags=["orders"])
orders_limiter = RateLimiter("orders", limit=60, window_seconds=60)
LIMITED = [Depends(orders_limiter.dependency())]


@router.get("", dependencies=LIMITED, summary="Orders placed by this buyer or on this device")
def list_orders(
    shopper: CurrentShopper,
    session: DbSession,
    q: Annotated[str, Query(max_length=160)] = "",
    status: OrderStatus | None = None,
    active_first: bool = False,
    cursor: str | None = None,
    checkout_id: Annotated[uuid.UUID | None, Query()] = None,
) -> OrderList:
    return service.list_orders(
        session,
        shopper,
        cursor=cursor,
        checkout_id=checkout_id,
        q=q.strip(),
        status=status,
        active_first=active_first,
    )


@router.get("/{order_id}", dependencies=LIMITED, summary="One order with its tracking timeline")
def get_order(order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> OrderDetail:
    return service.get_order(session, shopper, order_id)


@router.post(
    "/{order_id}/pay",
    dependencies=LIMITED,
    summary="Go back to the online payment an order still waits for",
    responses={
        409: {"description": "Nothing to pay: paid, cancelled or out of time"},
        503: {"description": "The gateway could not be reached; nothing changed"},
    },
)
def pay_for_order(
    order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession
) -> PaymentRedirect:
    """Safe to repeat: there is one payment per checkout, and it is never started twice."""
    return service.pay(session, shopper, order_id)


@router.post(
    "/{order_id}/delivery-code",
    dependencies=LIMITED,
    summary="Open the code for the rider at the door, where no SMS is sent (ADR 0039)",
    responses={409: {"description": "No code now: the rider is not there, or it has expired"}},
)
def open_delivery_code(
    order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession
) -> DeliveryCode:
    """Safe to repeat: it shows the same code until the rider asks for a new one."""
    return service.open_delivery_code(session, shopper, order_id)


@router.post(
    "/{order_id}/buy-again",
    dependencies=LIMITED,
    summary="Put a finished order's items back in the cart at today's offer",
)
def buy_again(
    order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession, response: Response
) -> BuyAgainResult:
    result, new_guest_token = service.buy_again(session, shopper, order_id)
    if new_guest_token:
        set_cart_cookie(response, new_guest_token, get_settings())
    return result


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


@router.post(
    "/{order_id}/return",
    dependencies=LIMITED,
    summary="Ask to return a delivered order (within the return window)",
)
def request_return(
    order_id: uuid.UUID,
    payload: IssueRequest,
    shopper: CurrentShopper,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> OrderDetail:
    return service.request_return(
        session,
        shopper,
        order_id,
        payload,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.post(
    "/{order_id}/problem",
    dependencies=LIMITED,
    summary="Report a problem with a delivered order: Cartmandu decides",
)
def report_problem(
    order_id: uuid.UUID,
    payload: IssueRequest,
    shopper: CurrentShopper,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> OrderDetail:
    return service.report_problem(
        session,
        shopper,
        order_id,
        payload,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.get(
    "/{order_id}/receipt",
    dependencies=LIMITED,
    summary="A printable receipt for a demo order (not a tax invoice)",
)
def get_receipt(order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> Receipt:
    return service.receipt(session, shopper, order_id)


@router.get(
    "/{order_id}/gift-slip",
    dependencies=LIMITED,
    summary="A slip for a gift parcel: the message and the items, never a price (N4)",
)
def get_gift_slip(order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> GiftSlip:
    return service.gift_slip(session, shopper, order_id)
