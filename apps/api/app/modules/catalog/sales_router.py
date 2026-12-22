"""Festival sales (Nepal roadmap N9, ADR 0034): public pages, seller opt-in, admin events."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.catalog import service
from app.modules.catalog.schemas import (
    AdminSaleOut,
    CurrentSaleOut,
    SaleEventIn,
    SaleEventOut,
    SaleOfferIn,
    SalePageOut,
    SaleThemeIn,
    SellerSaleOffer,
    SellerSaleOut,
)
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["sales"])

page_limiter = RateLimiter("sale-page", limit=120, window_seconds=60)
write_limiter = RateLimiter("sale-write", limit=30, window_seconds=60)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
Seller = Annotated[User, Depends(require_roles(UserRole.SELLER))]
WRITES = [Depends(limit_per_user(write_limiter))]


@router.get(
    "/sales/current",
    dependencies=[Depends(page_limiter.dependency())],
    summary="Running and upcoming festival sales, soonest first (home countdown)",
)
def current_sales(session: DbSession) -> list[CurrentSaleOut]:
    return service.current_sales(session)


@router.get(
    "/sales/{slug}",
    dependencies=[Depends(page_limiter.dependency())],
    summary="One festival sale and its offers, biggest saving first",
)
def sale_page(session: DbSession, slug: str) -> SalePageOut:
    return service.sale_page(session, slug)


@router.get("/seller/sales", summary="Sales open to join, with my listings in each")
def seller_sales(session: DbSession, seller: Seller) -> list[SellerSaleOut]:
    return service.seller_sales(session, seller.id)


@router.post(
    "/seller/sales/{event_id}/offers",
    status_code=status.HTTP_201_CREATED,
    dependencies=WRITES,
    summary="Put one of my listings, or all sizes of it, in a sale at my own price (5% lower)",
)
def opt_in(
    session: DbSession, seller: Seller, event_id: uuid.UUID, body: SaleOfferIn
) -> list[SellerSaleOffer]:
    return service.opt_in_sale(session, seller.id, event_id, body)


@router.get("/admin/sales", summary="Festival sales, newest first")
def admin_sales(session: DbSession, _: Admin) -> list[AdminSaleOut]:
    return service.list_sales_admin(session)


@router.post(
    "/admin/sales",
    status_code=status.HTTP_201_CREATED,
    dependencies=WRITES,
    summary="Create a festival sale (audited)",
)
def create_sale(
    session: DbSession, admin: Admin, body: SaleEventIn, request: Request
) -> SaleEventOut:
    return admin_service.create_sale(session, admin.id, body, request_id=request.state.request_id)


@router.patch(
    "/admin/sales/{event_id}",
    dependencies=WRITES,
    summary="Update the name and schedule of an upcoming sale (audited)",
)
def edit_sale(
    session: DbSession, admin: Admin, event_id: uuid.UUID, body: SaleEventIn, request: Request
) -> SaleEventOut:
    return admin_service.edit_sale(
        session, admin.id, event_id, body, request_id=request.state.request_id
    )


@router.patch(
    "/admin/sales/{event_id}/theme",
    dependencies=WRITES,
    summary="Set the artwork and names of a running or upcoming sale (audited)",
)
def set_theme(
    session: DbSession, admin: Admin, event_id: uuid.UUID, body: SaleThemeIn, request: Request
) -> SaleEventOut:
    return admin_service.set_sale_theme(
        session, admin.id, event_id, body, request_id=request.state.request_id
    )


@router.post(
    "/admin/sales/{event_id}/end",
    dependencies=WRITES,
    summary="End a festival sale now (audited)",
)
def end_sale(
    session: DbSession, admin: Admin, event_id: uuid.UUID, request: Request
) -> SaleEventOut:
    return admin_service.end_sale(session, admin.id, event_id, request_id=request.state.request_id)
