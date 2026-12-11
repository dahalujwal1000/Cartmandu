"""Public search endpoints, and the admin report of searches that found nothing (N3).

Matching rules live in search.service; the catalogue applies them."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import SuggestResponse
from app.modules.search import service
from app.modules.search.schemas import SearchMissOut, SynonymIn, SynonymOut
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["search"])

# Typing fires a request per pause; 120 a minute per IP is generous for people, not scrapers.
suggest_limiter = RateLimiter("search_suggest", limit=120, window_seconds=60)
admin_limiter = RateLimiter("admin-search", limit=60, window_seconds=60)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
ADMIN_LIMITED = [Depends(limit_per_user(admin_limiter))]


@router.get(
    "/search/suggest",
    dependencies=[Depends(suggest_limiter.dependency())],
    summary="Autosuggest categories and products while typing",
)
def suggest(
    session: DbSession,
    q: Annotated[str, Query(max_length=200, description="Partial search text")] = "",
) -> SuggestResponse:
    return catalog_service.suggest(session, q)


@router.get(
    "/admin/search-misses",
    dependencies=ADMIN_LIMITED,
    summary="Searches that found nothing, most frequent first",
)
def search_misses(
    admin: Admin, session: DbSession, limit: Annotated[int, Query(ge=1, le=200)] = 50
) -> list[SearchMissOut]:
    return [SearchMissOut.model_validate(m) for m in service.top_misses(session, limit)]


@router.get("/admin/search-synonyms", dependencies=ADMIN_LIMITED, summary="Admin synonyms")
def search_synonyms(admin: Admin, session: DbSession) -> list[SynonymOut]:
    return [SynonymOut.model_validate(s) for s in service.list_synonyms(session)]


@router.post(
    "/admin/search-synonyms",
    dependencies=ADMIN_LIMITED,
    status_code=status.HTTP_201_CREATED,
    summary="Make a word also find these terms (audited)",
)
def add_search_synonym(
    payload: SynonymIn, admin: Admin, session: DbSession, request: Request
) -> SynonymOut:
    return admin_service.add_search_synonym(
        session, admin.id, payload.term, payload.expands_to, request_id=request.state.request_id
    )


@router.delete(
    "/admin/search-synonyms/{synonym_id}",
    dependencies=ADMIN_LIMITED,
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an admin synonym (audited)",
)
def remove_search_synonym(
    synonym_id: uuid.UUID, admin: Admin, session: DbSession, request: Request
) -> Response:
    admin_service.remove_search_synonym(
        session, admin.id, synonym_id, request_id=request.state.request_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
