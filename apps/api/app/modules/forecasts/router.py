"""Seller restock suggestions from the demand forecaster (R26, ADR 0020)."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.forecasts import service
from app.modules.forecasts.schemas import RestockPage
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/seller", tags=["seller"])
Seller = Annotated[User, Depends(require_roles(UserRole.SELLER))]
limiter = RateLimiter("seller-restock", limit=60, window_seconds=60)


@router.get(
    "/restock",
    dependencies=[Depends(limit_per_user(limiter))],
    summary="My listings with forecast demand and restock suggestions, most urgent first",
)
def restock(session: DbSession, seller: Seller) -> RestockPage:
    return service.restock_page(session, seller.id, now=datetime.now(UTC))
