"""App factory and router registration."""

from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from app import __version__
from app.core import email, push
from app.core.config import get_settings, insecure_jwt_secret
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestGuard, register_middleware
from app.jobs import visits, worker
from app.modules.account.router import router as account_router
from app.modules.admin.router import router as admin_router
from app.modules.ads.router import router as ads_router
from app.modules.analytics.router import router as analytics_router
from app.modules.auth.router import router as auth_router
from app.modules.cart.router import router as cart_router
from app.modules.catalog.admin_router import router as category_admin_router
from app.modules.catalog.router import router as catalog_router
from app.modules.catalog.sales_router import router as sales_router
from app.modules.chat.router import router as chat_router
from app.modules.checkout.router import router as checkout_router
from app.modules.complaints.router import router as complaints_router
from app.modules.delivery.router import router as rider_router
from app.modules.festival.router import router as festival_router
from app.modules.forecasts.router import router as forecasts_router
from app.modules.health.router import router as health_router
from app.modules.media.router import router as media_router
from app.modules.notifications.router import router as notifications_router
from app.modules.orders.router import router as orders_router
from app.modules.payments.router import router as payments_router
from app.modules.pickup.router import router as pickup_router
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
    sales_router,
    festival_router,
    category_admin_router,
    cart_router,
    checkout_router,
    pickup_router,
    orders_router,
    payments_router,
    rider_router,
    seller_router,
    shops_router,
    share_router,
    questions_router,
    chat_router,
    complaints_router,
    wishlist_router,
    ads_router,
    analytics_router,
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
    configure_logging(json_lines=settings.log_format == "json")
    if settings.app_env != "test" and insecure_jwt_secret(settings.jwt_secret):
        # With a known secret anyone can sign a session for any account (ADR 0021).
        raise InsecureConfigError(
            "JWT_SECRET is empty, the public default or shorter than 32 characters. "
            "Run `make env` (new setup) or `make rotate-secrets`, or set a long random value."
        )
    push.check_key()
    email.check_setup()
    production = settings.app_env == "production"

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        # Tests drive the sweep directly; everywhere else it runs in the background (T6).
        # Production runs them in the worker container instead (RUN_JOBS=false, ADR 0031).
        stop = (
            worker.start_all(settings) if settings.app_env != "test" and settings.run_jobs else None
        )
        yield
        if stop is not None:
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
    if settings.jobs_on_visit and not settings.run_jobs:
        app.add_middleware(
            visits.JobsAfterVisits,
            jobs=worker.jobs(settings),
            settle_seconds=visits.SETTLE_SECONDS,
        )
    register_error_handlers(app)

    for router in API_ROUTERS:
        app.include_router(router, prefix=API_PREFIX)
    return app


app = create_app()
