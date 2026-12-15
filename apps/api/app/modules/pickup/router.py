"""Pickup points (Nepal roadmap N13): the public list for checkout, and admin management."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.pickup import service
from app.modules.pickup.schemas import (
    PickupPointIn,
    PickupPointList,
    PickupPointOut,
    PickupPointUpdate,
)
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["pickup"])

list_limiter = RateLimiter("pickup_points", limit=60, window_seconds=60)
write_limiter = RateLimiter("pickup-write", limit=60, window_seconds=60)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
WRITES = [Depends(limit_per_user(write_limiter))]


@router.get(
    "/pickup-points",
    dependencies=[Depends(list_limiter.dependency())],
    summary="Active pickup points, the buyer's district first, and the fee discount",
)
def list_points(
    session: DbSession, district: Annotated[str | None, Query(max_length=40)] = None
) -> PickupPointList:
    return service.public_list(session, district)


@router.get("/admin/pickup-points", summary="Every pickup point, hidden ones too")
def admin_points(session: DbSession, _: Admin) -> list[PickupPointOut]:
    return service.admin_list(session)


@router.post(
    "/admin/pickup-points",
    status_code=status.HTTP_201_CREATED,
    dependencies=WRITES,
    summary="Add a pickup point (audited)",
)
def create_point(
    session: DbSession, admin: Admin, body: PickupPointIn, request: Request
) -> PickupPointOut:
    return admin_service.create_pickup_point(
        session, admin.id, body, request_id=request.state.request_id
    )


@router.patch(
    "/admin/pickup-points/{point_id}",
    dependencies=WRITES,
    summary="Change or hide a pickup point (audited)",
)
def update_point(
    session: DbSession, admin: Admin, point_id: uuid.UUID, body: PickupPointUpdate, request: Request
) -> PickupPointOut:
    return admin_service.update_pickup_point(
        session, admin.id, point_id, body, request_id=request.state.request_id
    )
