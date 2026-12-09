"""Recommendation endpoints. HTTP only: parse, call the service, return a schema."""

from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import DbSession
from app.modules.auth.dependencies import CurrentShopper
from app.modules.recommendations import service
from app.modules.recommendations.schemas import RecommendationList

router = APIRouter(tags=["recommendations"])


@router.get(
    "/products/{slug}/recommendations",
    summary="Products that go with or are like this one (popular products if the model is off)",
)
def for_product(
    slug: str, session: DbSession, limit: Annotated[int, Query(ge=1, le=20)] = 8
) -> RecommendationList:
    return service.for_product(session, slug, k=limit)


@router.get(
    "/recommendations",
    summary="Products for this shopper, from their orders, cart and recently viewed products",
)
def for_shopper(
    shopper: CurrentShopper,
    session: DbSession,
    seen: Annotated[
        list[Annotated[str, Query(min_length=1, max_length=160, pattern=r"^[a-z0-9-]+$")]],
        Query(
            max_length=service.MAX_SEEN, description="Recently viewed product slugs, newest first"
        ),
    ] = [],  # noqa: B006 - FastAPI copies query defaults
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
) -> RecommendationList:
    return service.for_shopper(session, shopper, seen, k=limit)
