"""Public search endpoints. Matching rules live in search.service; the catalogue applies them."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import SuggestResponse

router = APIRouter(prefix="/search", tags=["search"])

# Typing fires a request per pause; 120 a minute per IP is generous for people, not scrapers.
suggest_limiter = RateLimiter("search_suggest", limit=120, window_seconds=60)


@router.get(
    "/suggest",
    dependencies=[Depends(suggest_limiter.dependency())],
    summary="Autosuggest categories and products while typing",
)
def suggest(
    session: DbSession,
    q: Annotated[str, Query(max_length=200, description="Partial search text")] = "",
) -> SuggestResponse:
    return catalog_service.suggest(session, q)
