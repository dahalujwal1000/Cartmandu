"""The buyer's (or guest's) orders: list, detail with timeline, cancel."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi import status as codes

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.cookies import set_cart_cookie
from app.modules.auth.dependencies import CurrentShopper
from app.modules.checkout.schemas import PaymentRedirect
from app.modules.delivery.schemas import DoorProblemRequest
from app.modules.escrow.service import OrderStatus
from app.modules.media.schemas import MediaOut
from app.modules.media.uploads import PHOTO_BODY, PhotoUpload
from app.modules.orders import after_delivery, service, tracking
from app.modules.orders.models import IssueKind
from app.modules.orders.schemas import (
    BuyAgainResult,
    CancelRequest,
    DeliveryCode,
    GiftSlip,
    IssueRequest,
    OrderDetail,
    OrderList,
    OrderLookup,
    Receipt,
    TrackedOrder,
)

router = APIRouter(prefix="/orders", tags=["orders"])
orders_limiter = RateLimiter("orders", limit=60, window_seconds=60)
LIMITED = [Depends(orders_limiter.dependency())]
proof_limiter = RateLimiter("proof-upload", limit=20, window_seconds=60)
lookup_limiter = RateLimiter("order-lookup", limit=20, window_seconds=600)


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


@router.post(
    "/lookup",
    dependencies=[Depends(lookup_limiter.dependency())],
    summary="Where a guest's order is, by its number and phone",
    responses={404: {"description": "No guest order with this number and phone"}},
)
def look_up_order(body: OrderLookup, session: DbSession) -> TrackedOrder:
    return tracking.find(session, body.number, body.phone)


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
    "/{order_id}/door-problem",
    dependencies=LIMITED,
    summary="Something is wrong with the parcel opened with the rider: stop the code (ADR 0044)",
    responses={409: {"description": "The rider is not at the door"}},
)
def report_door_problem(
    order_id: uuid.UUID, payload: DoorProblemRequest, shopper: CurrentShopper, session: DbSession
) -> OrderDetail:
    """The rider reads it and takes the parcel back. Said again, it replaces the first answer."""
    return service.report_door_problem(session, shopper, order_id, payload)


@router.delete(
    "/{order_id}/door-problem",
    dependencies=LIMITED,
    summary="The parcel is fine after all: the code works again",
)
def withdraw_door_problem(
    order_id: uuid.UUID, shopper: CurrentShopper, session: DbSession
) -> OrderDetail:
    return service.withdraw_door_problem(session, shopper, order_id)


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
    "/{order_id}/photos",
    status_code=codes.HTTP_201_CREATED,
    dependencies=[Depends(proof_limiter.dependency())],
    summary="Upload a photo that shows what is wrong with a delivered order",
    description="The body is the photo itself, as for `POST /media`, and guests can send one too. "
    "Send its id with the return or the report within 24 hours, or it is deleted. Only the buyer, "
    "the shop and admins get links to it, and the links expire.",
    openapi_extra=PHOTO_BODY,
)
def add_photo(
    order_id: uuid.UUID, body: PhotoUpload, shopper: CurrentShopper, session: DbSession
) -> MediaOut:
    return after_delivery.add_photo(session, shopper, order_id, *body)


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
    return after_delivery.open_issue(
        session,
        shopper,
        order_id,
        IssueKind.RETURN,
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
    return after_delivery.open_issue(
        session,
        shopper,
        order_id,
        IssueKind.PROBLEM,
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
