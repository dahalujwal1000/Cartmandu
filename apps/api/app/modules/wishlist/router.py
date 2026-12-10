from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.users.service import User, UserRole
from app.modules.wishlist import service
from app.modules.wishlist.schemas import WishlistChanges, WishlistOut

router = APIRouter(prefix="/wishlist", tags=["wishlist"])
Buyer = Annotated[User, Depends(require_roles(UserRole.BUYER))]
LIMITED = [Depends(limit_per_user(RateLimiter("wishlist", 60, 60)))]


@router.get("", summary="My saved products, newest first")
def get_wishlist(user: Buyer, session: DbSession) -> WishlistOut:
    return service.get(session, user.id)


@router.put("/{slug}", dependencies=LIMITED, summary="Save a product (saving again is a no-op)")
def add(slug: str, user: Buyer, session: DbSession) -> WishlistOut:
    return service.add(session, user.id, slug)


@router.patch("/{slug}", dependencies=LIMITED, summary="Turn the back-in-stock alert on or off")
def change(slug: str, user: Buyer, session: DbSession, body: WishlistChanges) -> WishlistOut:
    return service.set_stock_alert(session, user.id, slug, body.wants_stock_alert)


@router.delete("/{slug}", dependencies=LIMITED, summary="Remove a saved product")
def remove(slug: str, user: Buyer, session: DbSession) -> WishlistOut:
    return service.remove(session, user.id, slug)
