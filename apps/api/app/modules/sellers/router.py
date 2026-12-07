"""Seller panel endpoints (Phase 3). Slice 2: own orders and shipping."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import require_roles
from app.modules.sellers import service
from app.modules.sellers.schemas import SellerOrder, SellerOrderList
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/seller", tags=["seller"])
Seller = Annotated[User, Depends(require_roles(UserRole.SELLER))]
seller_limiter = RateLimiter("seller", limit=60, window_seconds=60)
LIMITED = [Depends(seller_limiter.dependency())]


@router.get("/orders", dependencies=LIMITED, summary="My orders, newest first")
def list_orders(seller: Seller, session: DbSession) -> SellerOrderList:
    return service.list_orders(session, seller.id)


@router.post(
    "/orders/{order_id}/ship",
    dependencies=LIMITED,
    summary="Hand the parcel to a rider (assigned automatically)",
)
def ship(
    order_id: uuid.UUID,
    seller: Seller,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> SellerOrder:
    return service.ship(
        session,
        seller.id,
        order_id,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )
