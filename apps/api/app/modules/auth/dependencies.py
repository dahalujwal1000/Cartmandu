"""The one shared authentication and role check used by every protected endpoint.

Default is deny: `tests/integration/test_rbac.py` fails if any route outside the public
allow-list does not depend on `get_current_user`.
"""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Request

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.errors import NotAuthenticatedError, PermissionDeniedError
from app.core.security import tokens_match
from app.modules.auth import service as auth_service
from app.modules.auth.cookies import ACCESS_COOKIE, CSRF_COOKIE, CSRF_HEADER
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
