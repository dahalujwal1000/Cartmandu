"""Rider endpoints: assigned deliveries, arrival (sends the code), code check, failed attempt."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.checkout.schemas import AddressSnapshot
from app.modules.delivery import codes, service
from app.modules.delivery.schemas import (
    FailedRequest,
    OtpState,
    RiderCash,
    RiderItem,
    RiderTaskList,
    RiderTaskResponse,
    VerifyOtpRequest,
)
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/rider", tags=["rider"])
Rider = Annotated[User, Depends(require_roles(UserRole.RIDER))]
rider_limiter = RateLimiter("rider", limit=60, window_seconds=60)
otp_limiter = RateLimiter("otp-verify", limit=10, window_seconds=60)  # AGENTS.md 11 checklist
LIMITED = [Depends(limit_per_user(rider_limiter))]


def _response(view: service.RiderTask) -> RiderTaskResponse:
    settings = get_settings()
    otp = view.otp
    return RiderTaskResponse(
        id=view.task.id,
        order_id=view.order.id,
        order_number=view.order.number,
        attempt_no=view.task.attempt_no,
        status=view.task.status,
        payment_method=view.order.payment_method.value,
        cod_to_collect_paisa=view.cod_to_collect_paisa,
        address=AddressSnapshot.model_validate(view.order.checkout.address_snapshot),
        items=[
            RiderItem(
                name_en=i.name_en,
                name_ne=i.name_ne,
                variant_attributes=i.variant_attributes,
                quantity=i.quantity,
            )
            for i in view.order.items
        ],
        ships_from_district=view.order.ships_from_district,
        otp=OtpState(
            status=otp.status,
            expires_at=otp.expires_at,
            attempts_left=max(settings.otp_max_attempts - otp.attempts, 0),
            reissues_left=max(settings.otp_max_reissues - otp.reissue_count, 0),
            on_order_page=codes.on_order_page(),
        )
        if otp
        else None,
        problem=view.task.problem,
        problem_note=view.task.problem_note,
    )


@router.get("/tasks", dependencies=LIMITED, summary="Deliveries assigned to me, oldest first")
def list_tasks(rider: Rider, session: DbSession) -> RiderTaskList:
    return RiderTaskList(items=[_response(v) for v in service.rider_tasks(session, rider.id)])


@router.get("/tasks/{task_id}", dependencies=LIMITED, summary="One of my deliveries")
def get_task(task_id: uuid.UUID, rider: Rider, session: DbSession) -> RiderTaskResponse:
    return _response(service.rider_task(session, rider.id, task_id))


@router.post(
    "/tasks/{task_id}/arrived",
    dependencies=LIMITED,
    summary="I am at the door: send the buyer their delivery code",
)
def arrived(
    task_id: uuid.UUID, rider: Rider, session: DbSession, request: Request
) -> RiderTaskResponse:
    view = service.arrived(session, rider.id, task_id, request_id=request.state.request_id)
    return _response(view)


@router.post(
    "/tasks/{task_id}/resend-otp", dependencies=LIMITED, summary="Send the buyer a new code"
)
def resend_otp(
    task_id: uuid.UUID, rider: Rider, session: DbSession, request: Request
) -> RiderTaskResponse:
    view = service.resend(session, rider.id, task_id, request_id=request.state.request_id)
    return _response(view)


@router.post(
    "/tasks/{task_id}/verify-otp",
    dependencies=[Depends(limit_per_user(otp_limiter))],
    summary="Check the buyer's code; on success the order completes and escrow is released",
)
def verify_otp(
    task_id: uuid.UUID,
    payload: VerifyOtpRequest,
    rider: Rider,
    session: DbSession,
    request: Request,
) -> RiderTaskResponse:
    view = service.verify(
        session,
        rider.id,
        task_id,
        payload.code,
        cash_collected=payload.cash_collected,
        request_id=request.state.request_id,
    )
    return _response(view)


@router.post(
    "/tasks/{task_id}/failed", dependencies=LIMITED, summary="Record why it was not delivered"
)
def failed(
    task_id: uuid.UUID,
    payload: FailedRequest,
    rider: Rider,
    session: DbSession,
    request: Request,
) -> RiderTaskResponse:
    view = service.failed(
        session,
        rider.id,
        task_id,
        payload.reason,
        note=payload.note,
        problem=payload.problem,
        request_id=request.state.request_id,
    )
    return _response(view)


@router.get("/cash", dependencies=LIMITED, summary="The cash I carry: collected, handed over (N6)")
def my_cash(rider: Rider, session: DbSession) -> RiderCash:
    return service.rider_cash(session, rider.id)
