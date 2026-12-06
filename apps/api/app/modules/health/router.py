"""Liveness and readiness probes. No service layer: there are no business rules here."""

from fastapi import APIRouter, Response, status

from app import __version__
from app.core import db
from app.core.config import get_settings
from app.modules.health.schemas import HealthResponse, ReadinessResponse

router = APIRouter(tags=["health"])


@router.get("/health", summary="Liveness probe")
def health() -> HealthResponse:
    return HealthResponse(status="ok", version=__version__, environment=get_settings().app_env)


@router.get(
    "/health/ready",
    summary="Readiness probe (checks the database)",
    responses={503: {"model": ReadinessResponse, "description": "A dependency is unavailable"}},
)
def ready(response: Response) -> ReadinessResponse:
    if db.check_database():
        return ReadinessResponse(status="ok", database="ok")
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(status="unavailable", database="unavailable")
