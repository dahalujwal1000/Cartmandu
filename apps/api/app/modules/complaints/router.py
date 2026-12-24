import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import CurrentShopper, limit_per_user, require_roles
from app.modules.complaints import service
from app.modules.complaints.schemas import (
    AdminComplaintPage,
    ComplaintAnswer,
    ComplaintIn,
    ComplaintLookup,
    ComplaintOut,
)
from app.modules.users import service as users_service
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["complaints"])
Buyer = Annotated[User, Depends(require_roles(UserRole.BUYER))]
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
COMPLAIN_LIMIT = [Depends(RateLimiter("complaints", 5, 3600).dependency())]
LOOKUP_LIMIT = [Depends(RateLimiter("complaint-lookup", 20, 600).dependency())]
ADMIN_WRITES = [Depends(limit_per_user(RateLimiter("admin-complaints", 60, 60)))]


@router.post(
    "/complaints",
    status_code=status.HTTP_201_CREATED,
    dependencies=COMPLAIN_LIMIT,
    summary="Complain to Cartmandu, with or without an account (5 an hour)",
)
def complain(body: ComplaintIn, shopper: CurrentShopper, session: DbSession) -> ComplaintOut:
    user = users_service.get_by_id(session, shopper.user_id) if shopper.user_id else None
    return service.complain(session, user, body)


@router.get("/complaints", summary="My complaints and their answers, newest first")
def my_complaints(user: Buyer, session: DbSession) -> list[ComplaintOut]:
    return service.mine(session, user.id)


@router.post(
    "/complaints/lookup",
    dependencies=LOOKUP_LIMIT,
    summary="A complaint made without an account, by its number and contact",
    responses={404: {"description": "No such complaint with this contact"}},
)
def look_up(body: ComplaintLookup, session: DbSession) -> ComplaintOut:
    return service.look_up(session, body.number, body.contact)


@router.get("/admin/complaints", summary="Complaints: those waiting, or those answered")
def complaints_for_admin(
    _: Admin,
    session: DbSession,
    answered: bool = False,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> AdminComplaintPage:
    return service.for_admin(session, answered=answered, offset=offset)


@router.post(
    "/admin/complaints/{complaint_id}/answer",
    dependencies=ADMIN_WRITES,
    summary="Answer a complaint, once (audited)",
    responses={409: {"description": "It already has an answer"}},
)
def answer_complaint(
    complaint_id: uuid.UUID,
    body: ComplaintAnswer,
    admin: Admin,
    session: DbSession,
    request: Request,
) -> None:
    admin_service.answer_complaint(
        session, admin.id, complaint_id, body.answer, request_id=request.state.request_id
    )
