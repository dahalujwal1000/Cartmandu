"""Cart endpoints for buyers and guests. HTTP only: parse, call the service, return a schema."""

import uuid

from fastapi import APIRouter, Depends, Response, status

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.cookies import set_cart_cookie
from app.modules.auth.dependencies import CurrentShopper
from app.modules.cart import service
from app.modules.cart.schemas import AddItemRequest, CartResponse, UpdateItemRequest

router = APIRouter(prefix="/cart", tags=["cart"])

# Generous for people clicking +/-, low enough to stop scripted stock probing.
cart_limiter = RateLimiter("cart", limit=60, window_seconds=60)
LIMITED = [Depends(cart_limiter.dependency())]


@router.get("", summary="The current buyer's or guest's cart, priced live")
def get_cart(shopper: CurrentShopper, session: DbSession) -> CartResponse:
    return service.view(session, shopper)


@router.post(
    "/items",
    status_code=status.HTTP_201_CREATED,
    dependencies=LIMITED,
    summary="Add an offer to the cart (adds to the quantity if already there), or buy it now",
)
def add_item(
    payload: AddItemRequest, shopper: CurrentShopper, response: Response, session: DbSession
) -> CartResponse:
    cart, new_guest_token = service.add_item(
        session, shopper, payload.offer_id, payload.quantity, buy_now=payload.buy_now
    )
    if new_guest_token:
        set_cart_cookie(response, new_guest_token, get_settings())
    return cart


@router.patch(
    "/items/{item_id}",
    dependencies=LIMITED,
    summary="Change a line's quantity, or tick or untick it for checkout",
)
def update_item(
    item_id: uuid.UUID, payload: UpdateItemRequest, shopper: CurrentShopper, session: DbSession
) -> CartResponse:
    return service.update_item(
        session, shopper, item_id, payload.quantity, selected=payload.selected
    )


@router.post(
    "/items/{item_id}/save", dependencies=LIMITED, summary="Move a line to saved for later"
)
def save_for_later(item_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> CartResponse:
    return service.save_for_later(session, shopper, item_id)


@router.post(
    "/saved/{saved_id}/move-to-cart",
    dependencies=LIMITED,
    summary="Move a saved line back into the cart, ticked",
)
def move_to_cart(saved_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> CartResponse:
    return service.move_to_cart(session, shopper, saved_id)


@router.delete("/saved/{saved_id}", dependencies=LIMITED, summary="Remove a saved line")
def remove_saved(saved_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> CartResponse:
    return service.remove_saved(session, shopper, saved_id)


@router.delete("/items/{item_id}", dependencies=LIMITED, summary="Remove a line from the cart")
def remove_item(item_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> CartResponse:
    return service.remove_item(session, shopper, item_id)
