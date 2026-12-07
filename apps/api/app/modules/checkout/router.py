"""Addresses, delivery estimates, the checkout quote and placing the order. HTTP only."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import CurrentShopper, require_roles
from app.modules.checkout import service
from app.modules.checkout.schemas import (
    AddressResponse,
    CheckoutQuote,
    DeliveryEstimateResponse,
    LocationsResponse,
    PlaceOrderRequest,
    PlaceOrderResponse,
    QuoteRequest,
    SaveAddressRequest,
)
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["checkout"])

Buyer = Annotated[User, Depends(require_roles(UserRole.BUYER))]
quote_limiter = RateLimiter("checkout_quote", limit=30, window_seconds=60)
place_limiter = RateLimiter("checkout_place", limit=10, window_seconds=60)


@router.get("/locations", summary="Provinces and their districts, for address forms")
def list_locations() -> LocationsResponse:
    return service.list_locations()


@router.get(
    "/delivery/estimate",
    summary="Delivery days, fee and COD for offers shipped to a district",
)
def delivery_estimate(
    session: DbSession,
    district: Annotated[str, Query(min_length=2, max_length=40)],
    offer_id: Annotated[list[uuid.UUID], Query(max_length=service.MAX_ESTIMATE_OFFERS)],
) -> DeliveryEstimateResponse:
    return service.estimate_offers(session, district, offer_id)


@router.get("/addresses", summary="The buyer's saved addresses, default first")
def list_addresses(user: Buyer, session: DbSession) -> list[AddressResponse]:
    return service.list_addresses(session, user.id)


@router.post("/addresses", status_code=status.HTTP_201_CREATED, summary="Save an address")
def create_address(payload: SaveAddressRequest, user: Buyer, session: DbSession) -> AddressResponse:
    return service.create_address(session, user.id, payload)


@router.put("/addresses/{address_id}", summary="Replace a saved address")
def update_address(
    address_id: uuid.UUID, payload: SaveAddressRequest, user: Buyer, session: DbSession
) -> AddressResponse:
    return service.update_address(session, user.id, address_id, payload)


@router.delete(
    "/addresses/{address_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a saved address",
)
def delete_address(address_id: uuid.UUID, user: Buyer, session: DbSession) -> None:
    service.delete_address(session, user.id, address_id)


@router.post(
    "/checkout/quote",
    dependencies=[Depends(quote_limiter.dependency())],
    summary="Price the cart for an address: shipments, delivery dates, totals, payment options",
)
def checkout_quote(
    payload: QuoteRequest, shopper: CurrentShopper, session: DbSession
) -> CheckoutQuote:
    return service.quote(session, shopper, payload)


@router.post(
    "/checkout",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(place_limiter.dependency())],
    summary="Place the order: one order per seller, stock reserved, payment started",
)
def place_order(
    payload: PlaceOrderRequest,
    shopper: CurrentShopper,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> PlaceOrderResponse:
    return service.place_order(
        session,
        shopper,
        payload,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )
