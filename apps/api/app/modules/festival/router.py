"""The shop's festival look and shelf (ADR 0038): public reads, one admin setting."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.catalog.schemas import Festival
from app.modules.festival import service
from app.modules.festival.schemas import FestivalGifts, FestivalLookBody, FestivalPicks
from app.modules.festival.shelves import Person
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["festival"])

read_limiter = RateLimiter("festival", limit=120, window_seconds=60)
write_limiter = RateLimiter("festival-look", limit=30, window_seconds=60)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]


@router.get(
    "/festival/look",
    dependencies=[Depends(read_limiter.dependency())],
    summary="What the shop wears: the festival calendar, one festival, or none",
)
def festival_look(session: DbSession) -> FestivalLookBody:
    return FestivalLookBody(look=service.current_look(session))


@router.get(
    "/festival/picks",
    dependencies=[Depends(read_limiter.dependency())],
    summary="What to buy for a festival, and until when to order it",
)
def festival_picks(
    session: DbSession,
    theme: Festival,
    by: Annotated[
        date | None, Query(description="The day it must be there. Leaves out what cannot be.")
    ] = None,
    district: Annotated[str | None, Query(min_length=2, max_length=40)] = None,
    limit: Annotated[int, Query(ge=1, le=service.MAX_PICKS)] = 8,
) -> FestivalPicks:
    return service.picks(session, theme, by=by, district=district, limit=limit)


@router.get(
    "/festival/gifts",
    dependencies=[Depends(read_limiter.dependency())],
    summary="Gifts for a festival, by person and budget, page by page",
)
def festival_gifts(
    session: DbSession,
    theme: Festival,
    by: Annotated[
        date | None, Query(description="The day it must be there. Leaves out what cannot be.")
    ] = None,
    district: Annotated[str | None, Query(min_length=2, max_length=40)] = None,
    who: Annotated[Person | None, Query(description="Who the gift is for")] = None,
    max_price: Annotated[
        int | None,
        Query(ge=1, le=100_000_000, description="Paisa, delivery included, as on the card"),
    ] = None,
    offset: Annotated[int, Query(ge=0, le=5_000)] = 0,
    limit: Annotated[int, Query(ge=1, le=service.MAX_GIFTS)] = 12,
) -> FestivalGifts:
    return service.gifts(
        session,
        theme,
        by=by,
        district=district,
        who=who,
        max_price=max_price,
        offset=offset,
        limit=limit,
    )


@router.put(
    "/admin/festival/look",
    dependencies=[Depends(limit_per_user(write_limiter))],
    summary="Choose what the shop wears (audited)",
)
def choose_look(
    session: DbSession, admin: Admin, body: FestivalLookBody, request: Request
) -> FestivalLookBody:
    look = admin_service.set_festival_look(
        session, admin.id, body.look, request_id=request.state.request_id
    )
    return FestivalLookBody(look=look)
