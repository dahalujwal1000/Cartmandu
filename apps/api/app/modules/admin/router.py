"""Admin panel endpoints (Phase 3 slice 5, ADR 0011). Admins only. Every decision writes an
audit row; decisions that move money take an Idempotency-Key, so a double click acts once."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, status
from fastapi.responses import FileResponse

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import ledger, service
from app.modules.admin.ledger import LedgerCheckOut, LedgerPage
from app.modules.admin.schemas import (
    AdminActivity,
    AdminOverview,
    AdminUserOut,
    AdminUserPage,
    AuditEntity,
    AuditPage,
    CasePage,
    CloseOrder,
    CouponChanges,
    CouponIn,
    CouponOut,
    CouponPage,
    DecisionResult,
    DisputePage,
    DisputeResolution,
    FlaggedPage,
    HeldReviewPage,
    ModelsOverview,
    ReturnPage,
    ReturnResolution,
    ReviewDecisionIn,
    ReviewDecisionResult,
    SellerDecision,
    SellerDecisionResult,
    SellerPage,
    UserStatusIn,
    VerificationStatus,
)
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.delivery import service as delivery_service
from app.modules.delivery.schemas import HandoverRequest, HandoverResponse, RiderCashRow
from app.modules.media import service as media_service
from app.modules.questions.schemas import HideIn
from app.modules.users.service import SellerVerificationStatus, User, UserRole

router = APIRouter(prefix="/admin", tags=["admin"])
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
admin_limiter = RateLimiter("admin", limit=60, window_seconds=60)
LIMITED = [Depends(limit_per_user(admin_limiter))]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)]
Offset = Annotated[int, Query(ge=0, le=100_000)]


@router.get(
    "/activity",
    dependencies=LIMITED,
    summary="Marketplace orders and confirmed sales over 30 Kathmandu days",
)
def activity(admin: Admin, session: DbSession) -> AdminActivity:
    return service.activity(session)


@router.get("/overview", dependencies=LIMITED, summary="How many decisions are waiting")
def overview(admin: Admin, session: DbSession) -> AdminOverview:
    return service.overview(session)


@router.get("/sellers", dependencies=LIMITED, summary="Sellers by verification status")
def list_sellers(
    admin: Admin,
    session: DbSession,
    status: VerificationStatus = "pending",
    q: Annotated[str | None, Query(max_length=100)] = None,
    offset: Offset = 0,
) -> SellerPage:
    return service.list_sellers(session, SellerVerificationStatus(status), q=q, offset=offset)


@router.post(
    "/sellers/{seller_id}/verification",
    dependencies=LIMITED,
    summary="Verify or reject a seller (rejecting hides their listings)",
)
def decide_seller(
    seller_id: uuid.UUID,
    body: SellerDecision,
    admin: Admin,
    session: DbSession,
    request: Request,
) -> SellerDecisionResult:
    return service.decide_seller(
        session,
        admin.id,
        seller_id,
        body.decision,
        reason=body.reason,
        request_id=request.state.request_id,
    )


@router.get(
    "/sellers/{seller_id}/kyc-document",
    dependencies=LIMITED,
    summary="Open a seller's PAN/VAT certificate (admins only, N12)",
    response_class=FileResponse,
    responses={200: {"content": {"image/webp": {}, "application/pdf": {}}}},
)
def kyc_document(seller_id: uuid.UUID, _: Admin, session: DbSession) -> FileResponse:
    path, media_type = media_service.kyc_file(session, seller_id)
    return FileResponse(
        path,
        media_type=media_type,
        headers={
            "Cache-Control": "no-store",
            # A PDF may carry scripts or links: open it with nothing able to run.
            "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
            "Content-Disposition": f'inline; filename="kyc-{seller_id}.{path.suffix[1:]}"',
        },
    )


@router.get(
    "/returns", dependencies=LIMITED, summary="Returns sellers have not decided, oldest first"
)
def list_returns(admin: Admin, session: DbSession, offset: Offset = 0) -> ReturnPage:
    return service.list_returns(session, offset=offset)


@router.post(
    "/returns/{order_id}/decide",
    dependencies=LIMITED,
    summary="Refund a return or reject it (with a reason)",
)
def decide_return(
    order_id: uuid.UUID,
    body: ReturnResolution,
    admin: Admin,
    session: DbSession,
    request: Request,
    idempotency_key: IdempotencyKey,
) -> DecisionResult:
    return service.decide_return(
        session,
        admin.id,
        order_id,
        body.outcome,
        reason=body.reason,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.get("/orders", dependencies=LIMITED, summary="Every order, newest first, with a search")
def list_orders(
    admin: Admin,
    session: DbSession,
    q: Annotated[
        str, Query(max_length=100, description="Order number, shop, product or delivery phone")
    ] = "",
    offset: Offset = 0,
) -> CasePage:
    return service.list_orders(session, q=q, offset=offset)


@router.get("/disputes", dependencies=LIMITED, summary="Orders in dispute, longest waiting first")
def list_disputes(admin: Admin, session: DbSession, offset: Offset = 0) -> DisputePage:
    return service.list_disputes(session, offset=offset)


@router.post(
    "/disputes/{order_id}/resolve",
    dependencies=LIMITED,
    summary="Refund the buyer or release the money to the seller",
)
def resolve_dispute(
    order_id: uuid.UUID,
    body: DisputeResolution,
    admin: Admin,
    session: DbSession,
    request: Request,
    idempotency_key: IdempotencyKey,
) -> DecisionResult:
    return service.resolve_dispute(
        session,
        admin.id,
        order_id,
        body.outcome,
        reason=body.reason,
        cash_collected=body.cash_collected,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.get(
    "/flagged-orders",
    dependencies=LIMITED,
    summary="Failed deliveries and high-risk orders on their way",
)
def list_flagged(admin: Admin, session: DbSession, offset: Offset = 0) -> FlaggedPage:
    return service.list_flagged(session, offset=offset)


@router.post(
    "/flagged-orders/{order_id}/close",
    dependencies=LIMITED,
    summary="End a failed delivery: refund held money, or cancel",
)
def close_failed_delivery(
    order_id: uuid.UUID,
    body: CloseOrder,
    admin: Admin,
    session: DbSession,
    request: Request,
    idempotency_key: IdempotencyKey,
) -> DecisionResult:
    return service.close_failed_delivery(
        session,
        admin.id,
        order_id,
        reason=body.reason,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.get("/audit-log", dependencies=LIMITED, summary="Admin decisions, newest first")
def audit_log(
    admin: Admin,
    session: DbSession,
    entity_type: AuditEntity | None = None,
    offset: Offset = 0,
) -> AuditPage:
    return service.audit_log(session, entity_type=entity_type, offset=offset)


@router.get("/coupons", dependencies=LIMITED, summary="Coupons, newest first, with their uses")
def list_coupons(admin: Admin, session: DbSession, offset: Offset = 0) -> CouponPage:
    return service.list_coupons(session, offset=offset)


@router.post(
    "/coupons",
    status_code=status.HTTP_201_CREATED,
    dependencies=LIMITED,
    summary="Create a coupon (Cartmandu pays the discount)",
)
def create_coupon(body: CouponIn, admin: Admin, session: DbSession, request: Request) -> CouponOut:
    return service.create_coupon(session, admin.id, body, request_id=request.state.request_id)


@router.patch(
    "/coupons/{coupon_id}",
    dependencies=LIMITED,
    summary="Switch a coupon off or on, or change its end date or use limit",
)
def update_coupon(
    coupon_id: uuid.UUID,
    body: CouponChanges,
    admin: Admin,
    session: DbSession,
    request: Request,
) -> CouponOut:
    return service.update_coupon(
        session, admin.id, coupon_id, body, request_id=request.state.request_id
    )


@router.get(
    "/reviews",
    dependencies=LIMITED,
    summary="Reviews the fake-review detector held, longest waiting first",
)
def list_held_reviews(admin: Admin, session: DbSession, offset: Offset = 0) -> HeldReviewPage:
    return service.list_held_reviews(session, offset=offset)


@router.post(
    "/reviews/{review_id}/decision",
    dependencies=LIMITED,
    summary="Publish a held review or remove it from the shop",
)
def decide_review(
    review_id: uuid.UUID,
    body: ReviewDecisionIn,
    admin: Admin,
    session: DbSession,
    request: Request,
) -> ReviewDecisionResult:
    return service.decide_review(
        session,
        admin.id,
        review_id,
        body.decision,
        reason=body.reason,
        request_id=request.state.request_id,
    )


@router.get(
    "/models",
    dependencies=LIMITED,
    summary="The ML models in use and their test metrics against their baselines",
)
def models(admin: Admin) -> ModelsOverview:
    return service.models_overview()


@router.post(
    "/questions/{question_id}/hide",
    status_code=204,
    dependencies=LIMITED,
    summary="Hide a product question (audited; a reason is required)",
)
def hide_question(
    question_id: uuid.UUID, body: HideIn, admin: Admin, session: DbSession, request: Request
) -> None:
    service.hide_qa(
        session,
        admin.id,
        "question",
        question_id,
        reason=body.reason,
        request_id=request.state.request_id,
    )


@router.post(
    "/answers/{answer_id}/hide",
    status_code=204,
    dependencies=LIMITED,
    summary="Hide an answer to a product question (audited; a reason is required)",
)
def hide_answer(
    answer_id: uuid.UUID, body: HideIn, admin: Admin, session: DbSession, request: Request
) -> None:
    service.hide_qa(
        session,
        admin.id,
        "answer",
        answer_id,
        reason=body.reason,
        request_id=request.state.request_id,
    )


@router.get(
    "/users", dependencies=LIMITED, summary="Accounts, newest first; search and role filter"
)
def list_users(
    admin: Admin,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    role: UserRole | None = None,
    offset: Offset = 0,
) -> AdminUserPage:
    return service.list_users(session, q=q, role=role, offset=offset)


@router.post(
    "/users/{user_id}/deactivate",
    dependencies=LIMITED,
    summary="Deactivate an account: signs it out everywhere (audited; a reason is required)",
)
def deactivate_user(
    user_id: uuid.UUID, body: UserStatusIn, admin: Admin, session: DbSession, request: Request
) -> AdminUserOut:
    return service.set_user_active(
        session, admin.id, user_id, False, reason=body.reason, request_id=request.state.request_id
    )


@router.post(
    "/users/{user_id}/reactivate",
    dependencies=LIMITED,
    summary="Reactivate an account (audited; a reason is required)",
)
def reactivate_user(
    user_id: uuid.UUID, body: UserStatusIn, admin: Admin, session: DbSession, request: Request
) -> AdminUserOut:
    return service.set_user_active(
        session, admin.id, user_id, True, reason=body.reason, request_id=request.state.request_id
    )


# --- Rider cash (Nepal roadmap N6) --------------------------------------------------------------


@router.get(
    "/rider-cash",
    dependencies=LIMITED,
    summary="Cash each rider carries, most first; over Rs. 20,000 is flagged",
)
def rider_cash(admin: Admin, session: DbSession) -> list[RiderCashRow]:
    return delivery_service.riders_cash(session)


@router.post(
    "/rider-cash/{rider_id}/handovers",
    dependencies=LIMITED,
    status_code=201,
    summary="Record cash a rider handed over (audited; at most the cash in hand)",
)
def record_cash_handover(
    rider_id: uuid.UUID,
    body: HandoverRequest,
    admin: Admin,
    session: DbSession,
    request: Request,
    idempotency_key: IdempotencyKey,
) -> HandoverResponse:
    return service.record_cash_handover(
        session,
        admin.id,
        rider_id,
        body.amount_paisa,
        body.note,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.get("/ledger", dependencies=LIMITED, summary="The last checks of the whole ledger")
def ledger_page(admin: Admin, session: DbSession) -> LedgerPage:
    return ledger.page(session)


@router.post(
    "/ledger/check",
    dependencies=LIMITED,
    status_code=201,
    summary="Check now that the money of every order adds up (changes no order)",
)
def check_ledger(admin: Admin, session: DbSession) -> LedgerCheckOut:
    return ledger.check_now(session)
