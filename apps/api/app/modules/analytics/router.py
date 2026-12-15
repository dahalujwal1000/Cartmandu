"""Seller analytics (Nepal roadmap N16): count product views; the seller's report."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.analytics import service
from app.modules.analytics.schemas import SellerAnalytics
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["analytics"])

view_limiter = RateLimiter("product-views", limit=60, window_seconds=60)
Seller = Annotated[User, Depends(require_roles(UserRole.SELLER))]


@router.post(
    "/products/{slug}/viewed",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(view_limiter.dependency())],
    summary="Count one opening of a product page (a daily total; nothing about the visitor)",
)
def viewed(slug: str, session: DbSession) -> None:
    service.record_view(session, slug)


@router.get(
    "/seller/analytics",
    dependencies=[Depends(limit_per_user(RateLimiter("seller-analytics", 60, 60)))],
    summary="Views, add-to-carts, orders, conversion and returns per product",
)
def seller_analytics(
    user: Seller,
    session: DbSession,
    days: Annotated[int, Query(description="7 or 30")] = 7,
) -> SellerAnalytics:
    return service.seller_report(session, user.id, days)
