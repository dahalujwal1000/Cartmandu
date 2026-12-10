"""App factory and router registration."""

from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from app import __version__
from app.core.config import get_settings, insecure_jwt_secret
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestGuard, register_middleware
from app.jobs import forecast_batch, media_sweep, payment_sweep, review_check, wishlist_alerts
from app.modules.account.router import router as account_router
from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.cart.router import router as cart_router
from app.modules.catalog.router import router as catalog_router
from app.modules.checkout.router import router as checkout_router
from app.modules.delivery.router import router as rider_router
from app.modules.forecasts.router import router as forecasts_router
from app.modules.health.router import router as health_router
from app.modules.media.router import router as media_router
from app.modules.notifications.router import router as notifications_router
from app.modules.orders.router import router as orders_router
from app.modules.payments.router import router as payments_router
from app.modules.questions.router import router as questions_router
from app.modules.recommendations.router import router as recommendations_router
from app.modules.reviews.router import router as reviews_router
from app.modules.search.router import router as search_router
from app.modules.sellers.router import router as seller_router
from app.modules.share.router import router as share_router
from app.modules.shops.router import router as shops_router
from app.modules.site.router import router as site_router
from app.modules.wishlist.router import router as wishlist_router

API_PREFIX = "/api/v1"

# Every API router is mounted from this list. Declare auth on routes or in the APIRouter
# constructor, never as include-time dependencies, so tests/integration/test_rbac.py sees them.
API_ROUTERS: list[APIRouter] = [
    health_router,
    auth_router,
    account_router,
    catalog_router,
    search_router,
    cart_router,
    checkout_router,
    orders_router,
    payments_router,
    rider_router,
    seller_router,
    shops_router,
    share_router,
    questions_router,
    wishlist_router,
    site_router,
    admin_router,
    reviews_router,
    notifications_router,
    recommendations_router,
    forecasts_router,
    media_router,
]


def iter_api_routes() -> Iterator[tuple[str, str, APIRoute]]:
    """Yield (method, full path, route) for every API endpoint. Used by the RBAC tests."""
    for router in API_ROUTERS:
        for route in router.routes:
            if isinstance(route, APIRoute):
                for method in sorted(route.methods or ()):
                    yield method, f"{API_PREFIX}{route.path}", route


class InsecureConfigError(RuntimeError):
    pass


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging()
    if settings.app_env != "test" and insecure_jwt_secret(settings.jwt_secret):
        # With a known secret anyone can sign a session for any account (ADR 0021).
        raise InsecureConfigError(
            "JWT_SECRET is empty, the public default or shorter than 32 characters. "
            "Run `make env` (new setup) or `make rotate-secrets`, or set a long random value."
        )
    production = settings.app_env == "production"

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        # Tests drive the sweep directly; everywhere else it runs in the background (T6).
        background = settings.app_env != "test"
        stops = []
        if background and settings.payment_sweep_seconds > 0:
            stops.append(payment_sweep.start_background(settings.payment_sweep_seconds))
        if background and settings.review_check_seconds > 0:
            # Fake-review checks run after publishing, never in the request (AGENTS.md 9.5).
            stops.append(review_check.start_background(settings.review_check_seconds))
        if background and settings.forecast_batch_hours > 0:
            # Forecasts are a batch; the panel shows the last one if a run fails (AGENTS.md 9.5).
            stops.append(forecast_batch.start_background(settings.forecast_batch_hours))
        if background and settings.media_sweep_minutes > 0:
            stops.append(media_sweep.start_background(settings.media_sweep_minutes * 60))
        if background and settings.wishlist_alert_minutes > 0:
            stops.append(wishlist_alerts.start_background(settings.wishlist_alert_minutes * 60))
        yield
        for stop in stops:
            stop.set()

    app = FastAPI(
        lifespan=lifespan,
        title="Cartmandu API",
        version=__version__,
        # The schema and its explorer help development; production does not publish them.
        openapi_url=None if production else f"{API_PREFIX}/openapi.json",
        docs_url=None if production else "/api/docs",
        redoc_url=None,
    )
    app.add_middleware(RequestGuard)  # first added = innermost (see register_middleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "Idempotency-Key", "X-Request-ID", "X-CSRF-Token"],
    )
    register_middleware(app)
    register_error_handlers(app)

    for router in API_ROUTERS:
        app.include_router(router, prefix=API_PREFIX)
    return app


app = create_app()
