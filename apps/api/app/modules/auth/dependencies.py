"""The one shared authentication and role check used by every protected endpoint.

Default is deny: `tests/integration/test_rbac.py` fails if any route outside the public
allow-list does not depend on `get_current_user`.
"""

import math
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Request, Response

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.errors import NotAuthenticatedError, PermissionDeniedError, TooManyRequestsError
from app.core.rate_limit import RateLimiter
from app.core.security import tokens_match
from app.modules.auth import service as auth_service
from app.modules.auth.cookies import (
    ACCESS_COOKIE,
    CART_COOKIE,
    CSRF_COOKIE,
    CSRF_HEADER,
    clear_cart_cookie,
)
from app.modules.cart import service as cart_service
from app.modules.users.service import User, UserRole

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


class CsrfError(PermissionDeniedError):
    code = "csrf_failed"
    title = "Security check failed. Refresh the page and try again."


def verify_csrf(request: Request) -> None:
    if not tokens_match(request.cookies.get(CSRF_COOKIE), request.headers.get(CSRF_HEADER)):
        raise CsrfError()


def get_current_user(request: Request, session: DbSession) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise NotAuthenticatedError()
    user = auth_service.resolve_token(session, token, "access", get_settings())
    if request.method not in SAFE_METHODS:
        verify_csrf(request)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


class BuyersOnlyError(PermissionDeniedError):
    code = "buyers_only"
    title = "Only buyer accounts can shop. Sign in with a buyer account to continue."


def get_shopper(request: Request, response: Response, session: DbSession) -> cart_service.Shopper:
    """For endpoints open to guests (cart, checkout quote). The ONLY other way past default deny.

    - Signed in: the same checks as `get_current_user` (token, CSRF), and the role must be buyer.
      A guest cart left in this browser is merged into the buyer's cart and its cookie cleared.
    - Not signed in: a guest, identified by the cart cookie if it has one.
    `test_rbac.py` lists these routes in GUEST_ROUTES and checks they depend on this function.
    """
    guest_token = request.cookies.get(CART_COOKIE)
    if not request.cookies.get(ACCESS_COOKIE):
        return cart_service.Shopper(guest_token=guest_token)

    user = get_current_user(request, session)
    if user.role is not UserRole.BUYER:
        raise BuyersOnlyError()
    if guest_token:
        cart_service.merge_guest_cart(session, user.id, guest_token)
        clear_cart_cookie(response, get_settings())
    return cart_service.Shopper(user_id=user.id)


CurrentShopper = Annotated[cart_service.Shopper, Depends(get_shopper)]


def require_roles(*roles: UserRole) -> Callable[[User], User]:
    """Allow only the given roles, e.g. `Depends(require_roles(UserRole.ADMIN))`."""
    if not roles:
        raise ValueError("require_roles needs at least one role")
    allowed = frozenset(roles)

    def check_role(user: CurrentUser) -> User:
        if user.role not in allowed:
            raise PermissionDeniedError()
        return user

    return check_role


def limit_per_user(limiter: RateLimiter) -> Callable[[User], None]:
    """Rate-limit a signed-in route per account, after authentication (ADR 0021).

    Counting by user rather than by address means guests and other users cannot use up an
    admin's or a seller's allowance, even when everyone reaches the API through one proxy.
    Unauthenticated calls are refused (401) before they count at all.
    """

    def check(user: CurrentUser) -> None:
        wait = limiter.hit(f"{limiter.name}:user:{user.id}")
        if wait is not None:
            raise TooManyRequestsError(retry_after_seconds=max(1, math.ceil(wait)))

    return check
