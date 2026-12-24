"""Admin decisions (Phase 3 slice 5, ADR 0011): seller verification, disputes, failed deliveries,
and the audit log that records each of them. Money moves only through escrow transitions."""

import logging
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy.orm import Session

from app.core import ml
from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.admin import ledger, repository
from app.modules.admin.models import AuditLog
from app.modules.admin.schemas import (
    ActivityDay,
    AdminActivity,
    AdminOverview,
    AdminUserOut,
    AdminUserPage,
    AuditEntry,
    AuditPage,
    CaseOrder,
    CasePage,
    CouponChanges,
    CouponIn,
    CouponOut,
    CouponPage,
    DecisionResult,
    DeliveryInfo,
    DisputeCase,
    DisputeOrigin,
    DisputePage,
    FlaggedOrder,
    FlaggedPage,
    HeldReviewOut,
    HeldReviewPage,
    ModelMetrics,
    ModelsOverview,
    ReturnCase,
    ReturnPage,
    ReviewDecisionResult,
    ReviewFlag,
    SellerApplication,
    SellerCounts,
    SellerDecisionResult,
    SellerPage,
)
from app.modules.ads import service as ads_service
from app.modules.auth import service as auth_service
from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import (
    AdminCategory,
    CategoryIn,
    CategoryUpdate,
    SaleEventIn,
    SaleEventOut,
    SaleThemeIn,
)
from app.modules.chat import service as chat_service
from app.modules.checkout import service as checkout_service
from app.modules.complaints import service as complaints_service
from app.modules.delivery import service as delivery_service
from app.modules.delivery.schemas import HandoverResponse
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Facts, Order, OrderStatus
from app.modules.festival import service as festival_service
from app.modules.festival.schemas import ShopLook
from app.modules.media import service as media_service
from app.modules.orders import after_delivery, issues
from app.modules.orders import service as orders_service
from app.modules.pickup import service as pickup_service
from app.modules.pickup.schemas import PickupPointIn, PickupPointOut, PickupPointUpdate
from app.modules.questions import service as questions_service
from app.modules.reviews import service as reviews_service
from app.modules.search import service as search_service
from app.modules.search.schemas import SynonymOut
from app.modules.users import service as users_service
from app.modules.users.service import SellerVerificationStatus

S = OrderStatus
V = SellerVerificationStatus
PAGE_SIZE = 25
ORIGINS: dict[str | None, DisputeOrigin] = {
    "T15": "at_door",
    "T20": "after_completion",
    "T23": "return_contested",
}


class ReasonRequiredError(DomainError):
    code = "reason_required"
    title = "Give a reason: the seller is told why"


class NotDisputedError(ConflictError):
    code = "not_disputed"
    title = "This order is no longer in dispute"


class NotFailedDeliveryError(ConflictError):
    code = "not_failed_delivery"
    title = "This order is no longer a failed delivery"


class CashNotConfirmedError(DomainError):
    code = "cash_not_confirmed"
    title = "Confirm the rider collected the cash before releasing a cash-on-delivery order"


def _admin(admin_id: uuid.UUID) -> Actor:
    return Actor(ActorRole.ADMIN, admin_id)


def _next(offset: int, count: int, total: int) -> int | None:
    return offset + count if offset + count < total else None


def _record(
    session: Session,
    admin_id: uuid.UUID,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID,
    details: dict[str, Any],
    *,
    request_id: str | None,
    key: str | None = None,
) -> None:
    repository.add(
        session,
        AuditLog(
            actor_id=admin_id,
            actor_role=ActorRole.ADMIN.value,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details,
            request_id=request_id,
            idempotency_key=key,
        ),
    )


def activity(session: Session) -> AdminActivity:
    _, users = users_service.search_users(session, q=None, role=None, limit=0, offset=0)
    return AdminActivity(
        users=users,
        verified_sellers=users_service.seller_status_counts(session)[V.VERIFIED],
        days=[
            ActivityDay(day=day, placed=placed, delivered=delivered, gross_paisa=gross)
            for day, placed, delivered, gross in escrow_service.marketplace_activity(session)
        ],
    )


def overview(session: Session) -> AdminOverview:
    disputes, flagged = escrow_service.admin_queue_counts(session)
    pending = users_service.seller_status_counts(session)[V.PENDING]
    return AdminOverview(
        pending_sellers=pending,
        disputes=disputes,
        flagged_orders=flagged,
        held_reviews=reviews_service.held_count(session),
        returns_waiting=escrow_service.open_return_count(session),
        chat_reports=chat_service.open_report_count(session),
        complaints=complaints_service.open_count(session),
        ledger_problems=ledger.problem_orders(session),
    )


# --- Sellers ---------------------------------------------------------------------------------


def _seller_views(
    session: Session, accounts: Sequence[users_service.SellerAccount]
) -> list[SellerApplication]:
    counts = catalog_service.offer_counts_by_seller(session, [a.user_id for a in accounts])
    documents = media_service.kyc_documents(session, [a.user_id for a in accounts])
    return [
        SellerApplication(
            user_id=a.user_id,
            business_name=a.business_name,
            pan_vat_number=a.pan_vat_number,
            ships_from_district=a.ships_from_district,
            full_name=a.full_name,
            email=a.email,
            phone=a.phone,
            status=a.status.value,
            registered_at=a.registered_at,
            status_changed_at=a.status_changed_at,
            listings=counts.get(a.user_id, (0, 0))[0],
            listings_shown=counts.get(a.user_id, (0, 0))[1],
            kyc_document=documents.get(a.user_id),
        )
        for a in accounts
    ]


def list_sellers(
    session: Session, status: SellerVerificationStatus, *, q: str | None = None, offset: int = 0
) -> SellerPage:
    accounts, total = users_service.list_sellers(
        session, status, q=q, limit=PAGE_SIZE, offset=offset
    )
    counts = users_service.seller_status_counts(session)
    return SellerPage(
        items=_seller_views(session, accounts),
        total=total,
        counts=SellerCounts(
            pending=counts[V.PENDING], verified=counts[V.VERIFIED], rejected=counts[V.REJECTED]
        ),
        next_offset=_next(offset, len(accounts), total),
    )


def decide_seller(
    session: Session,
    admin_id: uuid.UUID,
    seller_id: uuid.UUID,
    decision: Literal["verified", "rejected"],
    *,
    reason: str | None,
    request_id: str | None = None,
) -> SellerDecisionResult:
    """Verify or reject a seller. Rejecting hides all their listings from buyers; verifying
    again does not show them, the seller chooses what to put back on sale."""
    status = V(decision)
    if status is V.REJECTED and not reason:
        raise ReasonRequiredError()
    old, account = users_service.set_seller_status(session, seller_id, status)
    if old is status:
        session.rollback()  # nothing changed: release the lock, write no audit row
        return SellerDecisionResult(
            seller=_seller_views(session, [account])[0], changed=False, listings_hidden=0
        )
    hidden = catalog_service.hide_seller_offers(session, seller_id) if status is V.REJECTED else 0
    # The certificate is needed only to decide: delete it 30 days from now (N12).
    media_service.schedule_kyc_deletion(session, seller_id, datetime.now(UTC))
    _record(
        session,
        admin_id,
        f"seller_{decision}",
        "seller",
        seller_id,
        {"from": old.value, "to": status.value, "reason": reason, "listings_hidden": hidden},
        request_id=request_id,
    )
    session.commit()
    return SellerDecisionResult(
        seller=_seller_views(session, [account])[0], changed=True, listings_hidden=hidden
    )


# --- Disputes and flagged orders -----------------------------------------------------------


def _cash_at_door(order: Order) -> int:
    if order.payment_method.prepaid or order.completed_at is not None:
        return 0
    return order.total_paisa - order.deposit_paisa


def _cases(session: Session, orders: Sequence[Order]) -> list[tuple[CaseOrder, Order, Any]]:
    """The shared part of every queue row, plus the order and its entry event."""
    ids = [o.id for o in orders]
    events: dict[uuid.UUID, Any] = {}
    for status in {o.status for o in orders}:
        events.update(
            escrow_service.latest_events_into(
                session, [o.id for o in orders if o.status is status], status
            )
        )
    held = escrow_service.held_by_order(session, ids)
    deliveries = delivery_service.delivery_summaries(session, ids)
    sellers = users_service.get_seller_summaries(session, list({o.seller_id for o in orders}))
    names = users_service.full_names(
        session, [o.buyer_id for o in orders] + [d.rider_id for d in deliveries.values()]
    )
    phones = users_service.phones(
        session, [o.seller_id for o in orders] + [d.rider_id for d in deliveries.values()]
    )
    rows = []
    for order in orders:
        event = events.get(order.id)
        found = deliveries.get(order.id)
        seller = sellers.get(order.seller_id)
        case = CaseOrder(
            id=order.id,
            number=order.number,
            placed_at=order.created_at,
            status=order.status.value,
            payment_method=order.payment_method.value,
            total_paisa=order.total_paisa,
            deposit_paisa=order.deposit_paisa,
            held_paisa=held.get(order.id, 0),
            cash_at_door_paisa=_cash_at_door(order),
            seller_name=seller.business_name if seller else "",
            seller_phone=phones.get(order.seller_id),
            buyer_phone=order.checkout.address_snapshot.get("phone"),
            buyer_name=names.get(order.buyer_id, ""),
            deliver_to_district=str(order.checkout.address_snapshot.get("district", "")),
            items=[orders_service.item_response(i) for i in order.items],
            since=event.created_at if event else order.updated_at,
            why=event.reason if event else None,
            delivery=DeliveryInfo(
                attempts=found.attempts,
                rider_name=names.get(found.rider_id),
                rider_phone=phones.get(found.rider_id),
                failure_reason=found.failure_reason.value if found.failure_reason else None,
                failure_note=found.failure_note,
                problem=found.problem.value if found.problem else None,
                problem_note=found.problem_note,
                wrong_codes=found.wrong_codes,
                code_resends=found.reissues,
            )
            if found
            else None,
        )
        rows.append((case, order, event))
    return rows


def list_orders(session: Session, *, q: str = "", offset: int = 0) -> CasePage:
    """Every order, newest first, for when someone calls about one."""
    orders, total = escrow_service.panel_orders(session, q=q, limit=PAGE_SIZE, offset=offset)
    items = [case for case, _, _ in _cases(session, orders)]
    return CasePage(items=items, total=total, next_offset=_next(offset, len(items), total))


def list_returns(session: Session, *, offset: int = 0) -> ReturnPage:
    """Return requests every seller still has to decide, longest waiting first (ADR 0022)."""
    orders, total = escrow_service.return_requests(session, limit=PAGE_SIZE, offset=offset)
    said = issues.of_orders(session, [o.id for o in orders])
    items = []
    for case, order, _event in _cases(session, orders):
        returns = [i for i in said.get(order.id, []) if i.kind.value == "return"]
        bal = escrow_service.balances(session, order.id)
        items.append(
            ReturnCase(
                **case.model_dump(),
                issue=issues.response(returns[0], order.status) if returns else None,
                refund_to_buyer_paisa=bal[escrow_service.LedgerAccount.SELLER]
                + bal[escrow_service.LedgerAccount.PLATFORM]
                + bal[escrow_service.LedgerAccount.ESCROW],
            )
        )
    return ReturnPage(items=items, total=total, next_offset=_next(offset, len(items), total))


def decide_return(
    session: Session,
    admin_id: uuid.UUID,
    order_id: uuid.UUID,
    outcome: Literal["refund", "reject"],
    *,
    reason: str | None,
    idempotency_key: str,
    request_id: str | None = None,
) -> DecisionResult:
    """Refund a return (T21) or reject it (T22) when the seller has not decided."""
    key = f"return:{order_id}:{idempotency_key}"
    done = _decided(session, key)
    if done is not None:
        return done
    order = after_delivery.decide_return(
        session,
        order_id,
        outcome,
        actor=_admin(admin_id),
        reason=reason,
        idempotency_key=key,
        request_id=request_id,
        commit=False,
    )
    action = "return_refunded" if outcome == "refund" else "return_rejected"
    _record(
        session,
        admin_id,
        action,
        "order",
        order.id,
        {"reason": reason},
        request_id=request_id,
        key=key,
    )
    session.commit()
    session.refresh(order)
    orders_service.send_refund(session, order)
    return DecisionResult(
        order_id=order.id, number=order.number, status=order.status.value, action=action
    )


def list_disputes(session: Session, *, offset: int = 0) -> DisputePage:
    orders, total = escrow_service.disputed_orders(session, limit=PAGE_SIZE, offset=offset)
    said = issues.of_orders(session, [o.id for o in orders])
    items = []
    for case, order, event in _cases(session, orders):
        if case.held_paisa > 0:
            refund = case.held_paisa
        else:  # paid out already: a refund takes it back from the seller and the platform
            bal = escrow_service.balances(session, order.id)
            refund = (
                bal[escrow_service.LedgerAccount.SELLER]
                + bal[escrow_service.LedgerAccount.PLATFORM]
            )
        about = said.get(order.id, [])
        released = case.held_paisa + case.cash_at_door_paisa
        commission = escrow_service.commission_paisa(released)
        items.append(
            DisputeCase(
                **case.model_dump(),
                issue=issues.response(about[-1], order.status) if about else None,
                origin=ORIGINS.get(event.transition if event else None, "other"),
                refund_to_buyer_paisa=refund,
                release_to_seller_paisa=released - commission,
                commission_paisa=commission,
            )
        )
    return DisputePage(items=items, total=total, next_offset=_next(offset, len(items), total))


def _decided(session: Session, key: str) -> DecisionResult | None:
    """The result of a decision already made with this key (a retried request)."""
    row = repository.find_by_key(session, key)
    if row is None:
        return None
    order = escrow_service.get_order(session, row.entity_id)
    assert order is not None  # noqa: S101 - the FK-free id came from a real order
    return DecisionResult(
        order_id=order.id, number=order.number, status=order.status.value, action=row.action
    )


def resolve_dispute(
    session: Session,
    admin_id: uuid.UUID,
    order_id: uuid.UUID,
    outcome: Literal["refund", "release"],
    *,
    reason: str,
    cash_collected: bool,
    idempotency_key: str,
    request_id: str | None = None,
) -> DecisionResult:
    """Refund the buyer (T24) or release the money to the seller (T25)."""
    key = f"dispute:{order_id}:{idempotency_key}"
    done = _decided(session, key)
    if done is not None:
        return done
    order = escrow_service.lock_order(session, order_id)
    if order is None:
        raise escrow_service.OrderNotFoundError()
    if order.status is not S.DISPUTED:
        raise NotDisputedError()
    cash = _cash_at_door(order)
    if outcome == "release" and cash > 0 and not cash_collected:
        raise CashNotConfirmedError()
    held = escrow_service.balances(session, order.id)[escrow_service.LedgerAccount.ESCROW]
    escrow_service.transition(
        session,
        order.id,
        S.REFUNDED if outcome == "refund" else S.COMPLETED,
        actor=_admin(admin_id),
        idempotency_key=key,
        reason=reason,
        facts=Facts(cod_cash_collected=cash_collected and cash > 0),
        request_id=request_id,
        commit=False,
    )
    action = "dispute_refunded" if outcome == "refund" else "dispute_released"
    details: dict[str, Any] = {"reason": reason, "held_paisa": held}
    if outcome == "release" and cash > 0:
        details["cash_collected_paisa"] = cash
    _record(session, admin_id, action, "order", order.id, details, request_id=request_id, key=key)
    session.commit()
    orders_service.send_refund(session, order)
    return DecisionResult(
        order_id=order.id, number=order.number, status=order.status.value, action=action
    )


def _flags(case: CaseOrder, order: Order) -> list[ReviewFlag]:
    flags: list[ReviewFlag] = []
    if order.status is S.FAILED_DELIVERY:
        flags.append("failed_delivery")
        attempts = case.delivery.attempts if case.delivery else 0
        if attempts >= escrow_service.MAX_DELIVERY_ATTEMPTS:
            flags.append("out_of_attempts")
    if order.risk_level is not None and order.risk_level.value == "high":
        flags.append("high_cod_risk")
    return flags


def list_flagged(session: Session, *, offset: int = 0) -> FlaggedPage:
    orders, total = escrow_service.orders_to_review(session, limit=PAGE_SIZE, offset=offset)
    items = []
    for case, order, _ in _cases(session, orders):
        close: Literal["refund", "cancel"] | None = None
        if order.status is S.FAILED_DELIVERY:
            close = "refund" if case.held_paisa > 0 else "cancel"
        items.append(
            FlaggedOrder(
                **case.model_dump(),
                flags=_flags(case, order),
                risk_level=order.risk_level.value if order.risk_level else None,
                risk_fallback=order.risk_fallback,
                risk_reasons=order.risk_reasons or [],
                close_action=close,
            )
        )
    return FlaggedPage(items=items, total=total, next_offset=_next(offset, len(items), total))


def close_failed_delivery(
    session: Session,
    admin_id: uuid.UUID,
    order_id: uuid.UUID,
    *,
    reason: str,
    idempotency_key: str,
    request_id: str | None = None,
) -> DecisionResult:
    """End a failed delivery: refund the held money (T17), or cancel when none is held (T18).
    Either way the stock goes back to the seller's listing."""
    key = f"close:{order_id}:{idempotency_key}"
    done = _decided(session, key)
    if done is not None:
        return done
    order = escrow_service.lock_order(session, order_id)
    if order is None:
        raise escrow_service.OrderNotFoundError()
    if order.status is not S.FAILED_DELIVERY:
        raise NotFailedDeliveryError()
    held = escrow_service.balances(session, order.id)[escrow_service.LedgerAccount.ESCROW]
    refund = held > 0
    escrow_service.transition(
        session,
        order.id,
        S.REFUNDED if refund else S.CANCELLED,
        actor=_admin(admin_id),
        idempotency_key=key,
        reason=reason,
        request_id=request_id,
        commit=False,
    )
    action = "order_refunded" if refund else "order_cancelled"
    _record(
        session,
        admin_id,
        action,
        "order",
        order.id,
        {"reason": reason, "held_paisa": held},
        request_id=request_id,
        key=key,
    )
    session.commit()
    orders_service.send_refund(session, order)
    return DecisionResult(
        order_id=order.id, number=order.number, status=order.status.value, action=action
    )


# --- Audit log -------------------------------------------------------------------------------


def audit_log(session: Session, *, entity_type: str | None = None, offset: int = 0) -> AuditPage:
    rows, total = repository.list_entries(
        session, entity_type=entity_type, limit=PAGE_SIZE, offset=offset
    )
    actors = users_service.full_names(session, [r.actor_id for r in rows])
    sellers = users_service.get_seller_summaries(
        session, [r.entity_id for r in rows if r.entity_type == "seller"]
    )
    orders = {
        r.entity_id: escrow_service.get_order(session, r.entity_id)
        for r in rows
        if r.entity_type == "order"
    }

    def label(row: AuditLog) -> str:
        if row.entity_type == "coupon":
            return str(row.details.get("code", ""))
        if row.entity_type == "review":
            return str(row.details.get("product", ""))
        if row.entity_type == "user":  # M10a
            return str(row.details.get("email") or "")
        if row.entity_type == "ad_campaign":  # ADR 0032
            return str(row.details.get("brand", ""))
        if row.entity_type == "search_synonym":  # N3
            return str(row.details.get("term", ""))
        if row.entity_type == "rider":  # N6
            return str(row.details.get("rider", ""))
        if row.entity_type in ("sale_event", "category"):  # N9, N10
            return str(row.details.get("name", ""))
        if row.entity_type == "seller":
            seller = sellers.get(row.entity_id)
            return seller.business_name if seller else ""
        order = orders.get(row.entity_id)
        return order.number if order else ""

    items = [
        AuditEntry(
            id=r.id,
            at=r.created_at,
            actor_name=actors.get(r.actor_id, ""),
            action=r.action,
            entity_type=r.entity_type,
            entity_id=r.entity_id,
            label=label(r),
            details=r.details,
        )
        for r in rows
    ]
    return AuditPage(items=items, total=total, next_offset=_next(offset, len(items), total))


# --- Coupons (ADR 0015) ----------------------------------------------------------------------


def _coupon_out(view: checkout_service.CouponView) -> CouponOut:
    c = view.coupon
    return CouponOut(
        id=c.id,
        code=c.code,
        kind=c.kind.value,
        value=c.value,
        max_discount_paisa=c.max_discount_paisa,
        min_order_paisa=c.min_order_paisa,
        valid_from=c.valid_from,
        valid_to=c.valid_to,
        max_uses=c.max_uses,
        once_per_shopper=c.once_per_shopper,
        first_order_only=c.first_order_only,
        active=c.active,
        uses=view.uses,
        created_at=c.created_at,
    )


def list_coupons(session: Session, *, offset: int = 0) -> CouponPage:
    views, total = checkout_service.list_coupons(session, offset=offset, limit=PAGE_SIZE)
    items = [_coupon_out(v) for v in views]
    return CouponPage(items=items, total=total, next_offset=_next(offset, len(items), total))


def create_coupon(
    session: Session,
    admin_id: uuid.UUID,
    body: CouponIn,
    *,
    request_id: str | None,
    now: datetime | None = None,
) -> CouponOut:
    spec = checkout_service.CouponSpec(
        code=body.code,
        kind=checkout_service.CouponKind(body.kind),
        value=body.value,
        max_discount_paisa=body.max_discount_paisa,
        min_order_paisa=body.min_order_paisa,
        valid_from=body.valid_from or now or datetime.now(UTC),
        valid_to=body.valid_to,
        max_uses=body.max_uses,
        once_per_shopper=body.once_per_shopper,
        first_order_only=body.first_order_only,
    )
    if spec.valid_to is not None and spec.valid_to <= spec.valid_from:
        raise checkout_service.CouponWindowError()
    coupon = checkout_service.create_coupon(session, admin_id, spec)
    details = body.model_dump(mode="json", exclude={"valid_from"})
    _record(
        session, admin_id, "coupon_created", "coupon", coupon.id, details, request_id=request_id
    )
    session.commit()
    return _coupon_out(checkout_service.CouponView(coupon, 0))


def update_coupon(
    session: Session,
    admin_id: uuid.UUID,
    coupon_id: uuid.UUID,
    body: CouponChanges,
    *,
    request_id: str | None,
) -> CouponOut:
    sent = body.model_fields_set
    changes: dict[str, Any] = {}
    if "active" in sent and body.active is not None:
        changes["active"] = body.active
    if "valid_to" in sent:
        changes["valid_to"] = body.valid_to
    if "max_uses" in sent:
        changes["max_uses"] = body.max_uses
    view = checkout_service.update_coupon(session, coupon_id, **changes)
    details = {"code": view.coupon.code, **body.model_dump(mode="json", include=sent)}
    _record(
        session, admin_id, "coupon_updated", "coupon", coupon_id, details, request_id=request_id
    )
    session.commit()
    return _coupon_out(view)


# --- Held reviews (ADR 0019) -----------------------------------------------------------------


def list_held_reviews(session: Session, *, offset: int = 0) -> HeldReviewPage:
    rows, total = reviews_service.held_reviews(session, limit=PAGE_SIZE, offset=offset)
    return HeldReviewPage(
        items=[
            HeldReviewOut(
                id=r.id,
                product_slug=r.product_slug,
                product_name=r.product_name,
                author_name=r.author_name,
                rating=r.rating,
                title=r.title,
                body=r.body,
                fraud_score=r.fraud_score,
                flags=list(r.flags),  # codes were checked when stored
                created_at=r.created_at,
                edited_at=r.edited_at,
            )
            for r in rows
        ],
        total=total,
        next_offset=_next(offset, len(rows), total),
    )


def decide_review(
    session: Session,
    admin_id: uuid.UUID,
    review_id: uuid.UUID,
    decision: Literal["publish", "remove"],
    *,
    reason: str | None,
    request_id: str | None = None,
) -> ReviewDecisionResult:
    """Publish a held review, or remove it from the shop (it stays in the database). Removing
    needs a reason, kept in the audit log."""
    if decision == "remove" and not reason:
        raise ReasonRequiredError()
    review = reviews_service.moderate(session, review_id, decision, now=datetime.now(UTC))
    product = catalog_service.product_names(session, [review.product_id]).get(review.product_id)
    _record(
        session,
        admin_id,
        f"review_{decision}",
        "review",
        review_id,
        {
            "reason": reason,
            "product": product[1] if product else "",
            "fraud_score": review.fraud_score,
            "flags": review.fraud_flags or [],
            "model": review.fraud_model,
        },
        request_id=request_id,
    )
    session.commit()
    return ReviewDecisionResult(id=review.id, status=review.status.value)


# --- Model metrics -------------------------------------------------------------------------

MODELS_TIMEOUT_MS = 1000
log = logging.getLogger(__name__)


def models_overview() -> ModelsOverview:
    """The loaded models and their test metrics against their baselines, from the ML service.
    If it cannot be reached the page says so; nothing else depends on this."""
    try:
        body = ml.get_json("/v1/models", timeout_ms=MODELS_TIMEOUT_MS)
        models = [ModelMetrics.model_validate(m) for m in body["models"]]
    except (ml.MlUnavailable, KeyError, TypeError, ValueError) as exc:
        log.warning("Model metrics unavailable (%s)", exc)
        return ModelsOverview(available=False, models=[])
    return ModelsOverview(available=True, models=models)


def hide_qa(
    session: Session,
    admin_id: uuid.UUID,
    kind: Literal["question", "answer"],
    entity_id: uuid.UUID,
    *,
    reason: str,
    request_id: str | None = None,
) -> None:
    """Hide a product question or answer (M7). It stays in the database; the audit log keeps
    what it said and why it went."""
    hide = questions_service.hide_question if kind == "question" else questions_service.hide_answer
    body, slug = hide(session, entity_id)
    _record(
        session,
        admin_id,
        f"{kind}_hide",
        kind,
        entity_id,
        {"reason": reason, "product": slug, "text": body[:500]},
        request_id=request_id,
    )
    session.commit()


# --- Users (M10a) ------------------------------------------------------------------------------

USER_PAGE = 25


class CannotDeactivateSelfError(DomainError):
    status_code = 409
    code = "cannot_deactivate_self"
    title = "You cannot deactivate your own account"


class LastAdminError(DomainError):
    status_code = 409
    code = "last_admin"
    title = "The last active admin cannot be deactivated"


class UserNotFoundError(NotFoundError):
    code = "user_not_found"
    title = "User not found"


def _user_out(session: Session, user: users_service.User) -> AdminUserOut:
    is_admin = user.role is users_service.UserRole.ADMIN
    return AdminUserOut(
        id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        role=user.role.value,
        is_active=user.is_active,
        created_at=user.created_at,
        business_name=user.seller_profile.business_name if user.seller_profile else None,
        two_factor=is_admin and auth_service.two_factor_enabled(session, user.id),
    )


def list_users(
    session: Session, *, q: str | None, role: users_service.UserRole | None, offset: int
) -> AdminUserPage:
    rows, total = users_service.search_users(
        session, q=(q or "").strip() or None, role=role, limit=USER_PAGE, offset=offset
    )
    nxt = offset + USER_PAGE if offset + USER_PAGE < total else None
    return AdminUserPage(items=[_user_out(session, u) for u in rows], total=total, next_offset=nxt)


def set_user_active(
    session: Session,
    admin_id: uuid.UUID,
    user_id: uuid.UUID,
    active: bool,
    *,
    reason: str,
    request_id: str | None = None,
) -> AdminUserOut:
    user = users_service.get_by_id(session, user_id)
    if user is None or user.is_guest or user.deleted_at is not None:
        raise UserNotFoundError()
    if not active:
        if user.id == admin_id:
            raise CannotDeactivateSelfError()
        if (
            user.role is users_service.UserRole.ADMIN
            and user.is_active
            and users_service.count_active_admins(session) <= 1
        ):
            raise LastAdminError()
    if user.is_active != active:
        users_service.set_active(user, active)
        if not active:
            auth_service.end_all_sessions(session, user.id)
        _record(
            session,
            admin_id,
            "user_reactivate" if active else "user_deactivate",
            "user",
            user.id,
            {"reason": reason, "role": user.role.value, "email": user.email},
            request_id=request_id,
        )
    session.commit()
    return _user_out(session, user)


# --- Ads (ADR 0032) ----------------------------------------------------------------------------


class CampaignNotFoundError(NotFoundError):
    code = "campaign_not_found"
    title = "Campaign not found"


def review_ad(
    session: Session,
    admin_id: uuid.UUID,
    campaign_id: uuid.UUID,
    decision: Literal["approve", "reject"],
    note: str | None,
    *,
    request_id: str | None = None,
) -> None:
    """Approve a seller's campaign so it can serve, or reject it with a note (N16)."""
    campaign = ads_service.review(session, campaign_id, decision, note)
    _record(
        session,
        admin_id,
        "ad_approved" if decision == "approve" else "ad_rejected",
        "ad_campaign",
        campaign_id,
        {"brand": campaign.brand, "slot": campaign.slot, "note": note},
        request_id=request_id,
    )
    session.commit()


def set_ad_active(
    session: Session,
    admin_id: uuid.UUID,
    campaign_id: uuid.UUID,
    active: bool,
    *,
    request_id: str | None = None,
) -> None:
    campaign = ads_service.set_active(session, campaign_id, active)
    if campaign is None:
        raise CampaignNotFoundError()
    _record(
        session,
        admin_id,
        "ad_resume" if active else "ad_pause",
        "ad_campaign",
        campaign_id,
        {"brand": campaign.brand, "slot": campaign.slot},
        request_id=request_id,
    )
    session.commit()


# --- Search synonyms (Nepal roadmap N3) ---------------------------------------------------------


def add_search_synonym(
    session: Session,
    admin_id: uuid.UUID,
    term: str,
    expands_to: list[str],
    *,
    request_id: str | None = None,
) -> SynonymOut:
    row = search_service.add_synonym(session, term, expands_to, admin_id)
    _record(
        session,
        admin_id,
        "synonym_added",
        "search_synonym",
        row.id,
        {"term": row.term, "expands_to": row.expands_to},
        request_id=request_id,
    )
    session.commit()
    search_service.clear_synonym_cache()
    return SynonymOut.model_validate(row)


def remove_search_synonym(
    session: Session, admin_id: uuid.UUID, synonym_id: uuid.UUID, *, request_id: str | None = None
) -> None:
    term = search_service.remove_synonym(session, synonym_id)
    _record(
        session,
        admin_id,
        "synonym_removed",
        "search_synonym",
        synonym_id,
        {"term": term},
        request_id=request_id,
    )
    session.commit()
    search_service.clear_synonym_cache()


# --- Rider cash (Nepal roadmap N6) --------------------------------------------------------------


def record_cash_handover(
    session: Session,
    admin_id: uuid.UUID,
    rider_id: uuid.UUID,
    amount_paisa: int,
    note: str | None,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> HandoverResponse:
    handover, created = delivery_service.record_handover(
        session,
        rider_id=rider_id,
        amount_paisa=amount_paisa,
        note=note,
        recorded_by=admin_id,
        idempotency_key=idempotency_key,
    )
    if created:
        _record(
            session,
            admin_id,
            "cash_handover",
            "rider",
            rider_id,
            {
                "rider": users_service.full_names(session, [rider_id]).get(rider_id, ""),
                "amount_paisa": amount_paisa,
                "note": handover.note,
                "handover_id": str(handover.id),
            },
            request_id=request_id,
        )
    session.commit()
    return handover


# --- Festival sales (N9, ADR 0034) -------------------------------------------------------------


def create_sale(
    session: Session,
    admin_id: uuid.UUID,
    body: SaleEventIn,
    *,
    request_id: str | None = None,
) -> SaleEventOut:
    event = catalog_service.create_sale(session, admin_id, body)
    _record(
        session,
        admin_id,
        "sale_created",
        "sale_event",
        event.id,
        {
            "name": event.name_en,
            "theme": event.theme,
            "starts_at": event.starts_at.isoformat(),
            "ends_at": event.ends_at.isoformat(),
        },
        request_id=request_id,
    )
    session.commit()
    return catalog_service.sale_out(event)


def edit_sale(
    session: Session,
    admin_id: uuid.UUID,
    event_id: uuid.UUID,
    body: SaleEventIn,
    *,
    request_id: str | None = None,
) -> SaleEventOut:
    event = catalog_service.edit_sale(session, event_id, body)
    _record(
        session,
        admin_id,
        "sale_updated",
        "sale_event",
        event.id,
        {
            "name": event.name_en,
            "theme": event.theme,
            "starts_at": event.starts_at.isoformat(),
            "ends_at": event.ends_at.isoformat(),
        },
        request_id=request_id,
    )
    session.commit()
    return catalog_service.sale_out(event)


def set_sale_theme(
    session: Session,
    admin_id: uuid.UUID,
    event_id: uuid.UUID,
    body: SaleThemeIn,
    *,
    request_id: str | None = None,
) -> SaleEventOut:
    event, before = catalog_service.set_sale_theme(session, event_id, body)
    renamed = {"before": before} if before != event.name_en else {}
    _record(
        session,
        admin_id,
        "sale_updated",
        "sale_event",
        event.id,
        {"name": event.name_en, "theme": event.theme, **renamed},
        request_id=request_id,
    )
    session.commit()
    return catalog_service.sale_out(event)


def end_sale(
    session: Session, admin_id: uuid.UUID, event_id: uuid.UUID, *, request_id: str | None = None
) -> SaleEventOut:
    event = catalog_service.end_sale(session, event_id)
    _record(
        session,
        admin_id,
        "sale_ended",
        "sale_event",
        event.id,
        {"name": event.name_en},
        request_id=request_id,
    )
    session.commit()
    return catalog_service.sale_out(event)


# --- The shop's festival look (ADR 0038) -------------------------------------------------------


def set_festival_look(
    session: Session, admin_id: uuid.UUID, look: ShopLook, *, request_id: str | None = None
) -> ShopLook:
    before = festival_service.current_look(session)
    if look == before:
        return look
    festival_service.set_look(session, look, admin_id)
    _record(
        session,
        admin_id,
        "festival_look_set",
        "festival_look",
        festival_service.LOOK_ENTITY_ID,
        {"look": look, "before": before},
        request_id=request_id,
    )
    session.commit()
    return look


# --- Categories (N10) ------------------------------------------------------------------------


def _category_row(session: Session, category_id: uuid.UUID) -> AdminCategory:
    return next(c for c in catalog_service.admin_categories(session) if c.id == category_id)


def create_category(
    session: Session, admin_id: uuid.UUID, body: CategoryIn, *, request_id: str | None = None
) -> AdminCategory:
    cat = catalog_service.create_category(session, body)
    _record(
        session,
        admin_id,
        "category_created",
        "category",
        cat.id,
        {"name": cat.name_en, "slug": cat.slug},
        request_id=request_id,
    )
    session.commit()
    return _category_row(session, cat.id)


def update_category(
    session: Session,
    admin_id: uuid.UUID,
    category_id: uuid.UUID,
    body: CategoryUpdate,
    *,
    request_id: str | None = None,
) -> AdminCategory:
    cat, changed = catalog_service.update_category(session, category_id, body)
    if changed:
        _record(
            session,
            admin_id,
            "category_updated",
            "category",
            cat.id,
            {"name": cat.name_en, "changed": changed},
            request_id=request_id,
        )
    session.commit()
    return _category_row(session, cat.id)


def reorder_categories(
    session: Session, admin_id: uuid.UUID, ids: list[uuid.UUID], *, request_id: str | None = None
) -> list[AdminCategory]:
    cats = catalog_service.reorder_categories(session, ids)
    first = cats[0]
    _record(
        session,
        admin_id,
        "category_reordered",
        "category",
        first.parent_id or first.id,
        {
            "name": first.parent.name_en if first.parent else "Top level",
            "order": [c.slug for c in cats],
        },
        request_id=request_id,
    )
    session.commit()
    return catalog_service.admin_categories(session)


def delete_category(
    session: Session, admin_id: uuid.UUID, category_id: uuid.UUID, *, request_id: str | None = None
) -> None:
    cat = catalog_service.delete_category(session, category_id)
    _record(
        session,
        admin_id,
        "category_deleted",
        "category",
        cat.id,
        {"name": cat.name_en, "slug": cat.slug},
        request_id=request_id,
    )
    session.commit()


# --- Pickup points (Nepal roadmap N13) ---------------------------------------------------------


def create_pickup_point(
    session: Session, admin_id: uuid.UUID, body: PickupPointIn, *, request_id: str | None
) -> PickupPointOut:
    point = pickup_service.create(session, body)
    _record(
        session,
        admin_id,
        "pickup_point_created",
        "pickup_point",
        point.id,
        body.model_dump(mode="json"),
        request_id=request_id,
    )
    session.commit()
    return PickupPointOut.model_validate(point)


def update_pickup_point(
    session: Session,
    admin_id: uuid.UUID,
    point_id: uuid.UUID,
    body: PickupPointUpdate,
    *,
    request_id: str | None,
) -> PickupPointOut:
    point = pickup_service.update(session, point_id, body)
    details = {"name": point.name, **body.model_dump(mode="json", exclude_unset=True)}
    _record(
        session,
        admin_id,
        "pickup_point_updated",
        "pickup_point",
        point.id,
        details,
        request_id=request_id,
    )
    session.commit()
    return PickupPointOut.model_validate(point)


# --- Chat reports (Nepal roadmap N14) -----------------------------------------------------------


def decide_chat_report(
    session: Session,
    admin_id: uuid.UUID,
    message_id: uuid.UUID,
    decision: Literal["keep", "remove"],
    *,
    reason: str | None,
    request_id: str | None,
) -> None:
    """Keep a reported chat message, or remove it from the conversation (the row stays)."""
    message = chat_service.decide_report(session, message_id, decision)
    _record(
        session,
        admin_id,
        "chat_message_kept" if decision == "keep" else "chat_message_removed",
        "chat_message",
        message.id,
        {"reason": reason, "report": message.report_reason, "sender_role": message.sender_role},
        request_id=request_id,
    )
    session.commit()


# --- Complaints (ADR 0047) ----------------------------------------------------------------------


def answer_complaint(
    session: Session,
    admin_id: uuid.UUID,
    complaint_id: uuid.UUID,
    answer: str,
    *,
    request_id: str | None,
) -> None:
    complaint = complaints_service.answer(session, admin_id, complaint_id, answer)
    _record(
        session,
        admin_id,
        "complaint_answered",
        "complaint",
        complaint.id,
        {"number": complaint.shown_number},
        request_id=request_id,
    )
    session.commit()
