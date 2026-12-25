"""Role-based access: default deny, role isolation and CSRF on state-changing requests."""

from collections.abc import Callable
from typing import Annotated, Any

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import create_app, iter_api_routes
from app.modules.auth.dependencies import get_current_user, get_shopper, require_roles
from app.modules.users.service import User, UserRole
from tests.factories.users import csrf_headers, login, make_user

# Every route NOT listed here must require a signed-in user. Adding a public route means
# adding it here on purpose, in review.
PUBLIC_ROUTES = {
    ("GET", "/api/v1/pickup-points"),  # N13: the counters a buyer may collect from
    ("POST", "/api/v1/products/{slug}/viewed"),  # N16: a daily count, no visitor data
    ("GET", "/api/v1/media/evidence/{media_id}/{width}.webp"),  # the link is signed and expires
    ("GET", "/api/v1/health"),
    ("GET", "/api/v1/health/ready"),
    ("POST", "/api/v1/auth/register"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/refresh"),  # authenticates with the refresh cookie itself
    ("POST", "/api/v1/auth/logout"),
    ("GET", "/api/v1/auth/google/config"),
    ("POST", "/api/v1/auth/otp/request"),
    ("POST", "/api/v1/auth/otp/verify"),  # authenticates with the texted code itself
    ("POST", "/api/v1/auth/password/forgot"),
    ("POST", "/api/v1/auth/password/reset"),  # authenticates with the emailed link itself
    ("POST", "/api/v1/auth/google"),  # authenticates with Google's ID token itself
    # Catalogue browsing is public (docs/api/outline.md).
    ("GET", "/api/v1/categories"),
    ("GET", "/api/v1/categories/{slug}"),  # category page (N10)
    ("GET", "/api/v1/products"),
    ("GET", "/api/v1/deals"),  # real deals from price history (N8)
    ("GET", "/api/v1/sales/current"),  # festival sales (N9)
    ("GET", "/api/v1/sales/{slug}"),
    ("GET", "/api/v1/festival/look"),  # what the shop wears (ADR 0038)
    ("GET", "/api/v1/festival/picks"),
    ("GET", "/api/v1/festival/gifts"),
    ("GET", "/api/v1/products/{slug}"),
    ("GET", "/api/v1/products/{slug}/reviews"),  # published reviews are public
    ("GET", "/api/v1/media/{media_id}/{width}.webp"),  # photos on public pages (ADR 0023)
    ("GET", "/api/v1/shops/{slug}"),  # public shop pages (M5)
    ("GET", "/api/v1/site/policies"),  # figures quoted by the help and policy pages (M5)
    ("POST", "/api/v1/complaints/lookup"),  # number and contact, few tries (ADR 0047)
    ("POST", "/api/v1/orders/lookup"),  # number and phone, few tries (ADR 0046)
    ("GET", "/api/v1/products/{slug}/together"),  # what goes with it (ADR 0045)
    ("GET", "/api/v1/products/{slug}/questions"),  # product questions and answers (M7)
    ("GET", "/api/v1/share/products/{slug}"),  # link previews (M9)
    ("GET", "/api/v1/sitemap.xml"),  # for search engines (M9)
    ("GET", "/api/v1/robots.txt"),
    ("GET", "/api/v1/ads/home"),  # ADR 0032: anonymous visitor cookie only
    ("POST", "/api/v1/ads/events"),  # signed token + visitor cookie, rate limited
    ("GET", "/api/v1/products/{slug}/recommendations"),  # from the product alone, no shopper
    ("GET", "/api/v1/search/suggest"),
    # Address form data and delivery estimates are shown on public product pages.
    ("GET", "/api/v1/locations"),
    ("GET", "/api/v1/delivery/estimate"),
}

# Routes a guest may use (cart, checkout quote). They must depend on `get_shopper`, which
# applies every signed-in check (token, CSRF, buyer role) whenever a session cookie is present.
GUEST_ROUTES = {
    ("POST", "/api/v1/complaints"),  # with or without an account (ADR 0047)
    ("GET", "/api/v1/cart"),
    ("POST", "/api/v1/cart/items"),
    ("PATCH", "/api/v1/cart/items/{item_id}"),
    ("DELETE", "/api/v1/cart/items/{item_id}"),
    ("POST", "/api/v1/cart/items/{item_id}/save"),  # save for later, guests too (N11)
    ("POST", "/api/v1/cart/saved/{saved_id}/move-to-cart"),
    ("DELETE", "/api/v1/cart/saved/{saved_id}"),
    ("POST", "/api/v1/checkout/quote"),
    ("POST", "/api/v1/checkout"),
    ("GET", "/api/v1/orders"),
    ("GET", "/api/v1/orders/{order_id}"),
    ("GET", "/api/v1/orders/{order_id}/receipt"),  # printable receipt (M8)
    ("GET", "/api/v1/orders/{order_id}/gift-slip"),  # gift slip (N4)
    ("POST", "/api/v1/orders/{order_id}/photos"),  # proof for a return or report (ADR 0042)
    ("POST", "/api/v1/orders/{order_id}/cancel"),
    ("POST", "/api/v1/orders/{order_id}/pay"),
    ("POST", "/api/v1/orders/{order_id}/delivery-code"),  # owner or same device (ADR 0039)
    # Whoever has the order page says what is wrong with the parcel at the door (ADR 0044).
    ("POST", "/api/v1/orders/{order_id}/door-problem"),
    ("DELETE", "/api/v1/orders/{order_id}/door-problem"),
    ("POST", "/api/v1/orders/{order_id}/buy-again"),  # owner or same device (N2)
    # A guest returns or reports a problem from the device they ordered on (ADR 0022).
    ("POST", "/api/v1/orders/{order_id}/return"),
    ("POST", "/api/v1/orders/{order_id}/problem"),
    ("POST", "/api/v1/payments/{payment_id}/confirm"),
    ("GET", "/api/v1/payments/{payment_id}/qr"),  # own buyer or same device (N5)
    ("GET", "/api/v1/recommendations"),
}


def _calls(dependant: Dependant) -> set[Callable[..., Any]]:
    found: set[Callable[..., Any]] = set()
    for dep in dependant.dependencies:
        if dep.call is not None:
            found.add(dep.call)
        found |= _calls(dep)
    return found


def test_every_non_public_route_requires_authentication() -> None:
    unprotected = [
        f"{method} {path}"
        for method, path, route in iter_api_routes()
        if (method, path) not in PUBLIC_ROUTES | GUEST_ROUTES
        and get_current_user not in _calls(route.dependant)
    ]

    assert unprotected == [], f"Routes missing an auth dependency: {unprotected}"


def test_guest_routes_use_the_shopper_check() -> None:
    routes = {(method, path): route for method, path, route in iter_api_routes()}

    missing = [key for key in GUEST_ROUTES if get_shopper not in _calls(routes[key].dependant)]

    assert missing == []


def test_route_registry_covers_every_documented_endpoint() -> None:
    """Guards against a router mounted outside API_ROUTERS, which the check above would miss."""
    documented = {
        (method.upper(), path)
        for path, operations in create_app().openapi()["paths"].items()
        for method in operations
    }

    assert documented == {(method, path) for method, path, _ in iter_api_routes()}


def test_public_allow_list_has_no_stale_entries() -> None:
    assert {(method, path) for method, path, _ in iter_api_routes()} >= PUBLIC_ROUTES | GUEST_ROUTES


# --- role isolation, using probe routes guarded the same way real endpoints will be -----------

ROLES = list(UserRole)


@pytest.fixture
def probe_app(app: FastAPI) -> FastAPI:
    router = APIRouter(prefix="/api/v1/_probe")
    for role in ROLES:
        guard = require_roles(role)

        def endpoint(user: Annotated[User, Depends(guard)]) -> dict[str, str]:
            return {"role": user.role.value}

        router.add_api_route(f"/{role.value}", endpoint, methods=["GET"])
        router.add_api_route(f"/{role.value}", endpoint, methods=["POST"])
    app.include_router(router)
    return app


@pytest.mark.parametrize("actor", ROLES, ids=lambda r: r.value)
def test_each_role_reaches_only_its_own_endpoints(
    actor: UserRole, probe_app: FastAPI, client: TestClient, db_session: Session
) -> None:
    login(client, make_user(db_session, actor))

    for target in ROLES:
        response = client.get(f"/api/v1/_probe/{target.value}")
        expected = 200 if target is actor else 403
        assert response.status_code == expected, f"{actor} -> {target}: {response.text}"


def test_anonymous_gets_401_not_403(probe_app: FastAPI, client: TestClient) -> None:
    assert client.get("/api/v1/_probe/buyer").status_code == 401


def test_state_changing_request_without_csrf_header_is_refused(
    probe_app: FastAPI, client: TestClient, db_session: Session
) -> None:
    login(client, make_user(db_session, UserRole.ADMIN))

    refused = client.post("/api/v1/_probe/admin")
    allowed = client.post("/api/v1/_probe/admin", headers=csrf_headers(client))

    assert refused.status_code == 403
    assert refused.json()["code"] == "csrf_failed"
    assert allowed.status_code == 200


def test_require_roles_needs_at_least_one_role() -> None:
    with pytest.raises(ValueError, match="at least one role"):
        require_roles()
