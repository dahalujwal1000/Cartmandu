"""After delivery: returns, problem reports, their proof and the shop's side (ADR 0022, 0042).

Escrow alone changes an order's state. What is said along the way is kept in `order_issues`.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.modules.cart import service as cart_service
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import ActorRole, Order, OrderStatus
from app.modules.media import evidence
from app.modules.media.schemas import MediaOut
from app.modules.notifications import service as notifications_service
from app.modules.orders import issues, service
from app.modules.orders.models import IssueKind, OrderIssue
from app.modules.orders.schemas import IssueRequest, OrderDetail, ReturnOutcome

S = OrderStatus


class IssueExistsError(ConflictError):
    code = "issue_exists"
    title = "You have already sent this for this order"


class NoPhotosNeededError(ConflictError):
    code = "no_photos_needed"
    title = "Photos can be added when something is wrong with a delivered order"


class ReturnAcceptedError(ConflictError):
    code = "return_accepted"
    title = "You accepted this return: refund it once the item is back, or send it to Cartmandu"


class NotInDisputeError(ConflictError):
    code = "not_in_dispute"
    title = "Cartmandu is not deciding about this order"


class AlreadyAnsweredError(ConflictError):
    code = "already_answered"
    title = "Your side of this order is already with Cartmandu"


# --- The buyer -----------------------------------------------------------------------------------

_ISSUE_TARGET = {IssueKind.RETURN: S.RETURN_REQUESTED, IssueKind.PROBLEM: S.DISPUTED}


def add_photo(
    session: Session, shopper: cart_service.Shopper, order_id: uuid.UUID, data: bytes, kind: str
) -> MediaOut:
    """Keep a photo for the return or report the buyer is writing. Guests can send them too."""
    order = service.owned_order(session, shopper, order_id)
    if order.status is not S.COMPLETED:
        raise NoPhotosNeededError()
    return evidence.store(session, order.buyer_id, data, kind)


def open_issue(
    session: Session,
    shopper: cart_service.Shopper,
    order_id: uuid.UUID,
    kind: IssueKind,
    data: IssueRequest,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> OrderDetail:
    """Ask for a return (T19: the shop decides) or report a problem (T20: Cartmandu decides)."""
    order = service.owned_order(session, shopper, order_id)
    target = _ISSUE_TARGET[kind]
    if issues.of_kind(session, order.id, kind) is not None:
        if order.status is target:
            return service.detail(session, order)  # the same request again: nothing new
        raise IssueExistsError()
    photos = evidence.attach(session, order.buyer_id, data.photo_ids)
    escrow_service.transition(
        session,
        order.id,
        target,
        actor=escrow_service.Actor(ActorRole.BUYER, order.buyer_id),
        idempotency_key=f"buyer-{kind.value}:{idempotency_key}",
        reason=data.reason.value,
        request_id=request_id,
        commit=False,
    )
    session.add(
        OrderIssue(
            order_id=order.id, kind=kind, reason=data.reason, details=data.details, photos=photos
        )
    )
    session.commit()
    session.refresh(order)
    return service.detail(session, order)


# --- The shop ------------------------------------------------------------------------------------


def accept_return(session: Session, order: Order, note: str) -> None:
    """The shop takes the item back and says how it gets there. The state stays the same: the
    money goes back once the item is there. Accepting again changes nothing."""
    escrow_service.lock_order(session, order.id)  # a decision may be on its way
    issue = issues.of_kind(session, order.id, IssueKind.RETURN)
    if issue is None or order.status is not S.RETURN_REQUESTED:
        raise escrow_service.IllegalTransitionError()
    if issue.accepted_at is not None:
        return
    issue.accepted_at = datetime.now(UTC)
    issue.accept_note = note
    notifications_service.return_accepted(
        session, order_id=order.id, number=order.number, buyer_id=order.buyer_id
    )
    session.commit()


def _to_answer(session: Session, order: Order) -> OrderIssue:
    """The report or return that Cartmandu is deciding about, if the shop may still answer it."""
    said = issues.of_orders(session, [order.id]).get(order.id, [])
    if order.status is not S.DISPUTED or not said:
        raise NotInDisputeError()
    if said[-1].answered_at is not None:
        raise AlreadyAnsweredError()
    return said[-1]


def add_shop_photo(session: Session, order: Order, data: bytes, kind: str) -> MediaOut:
    _to_answer(session, order)
    return evidence.store(session, order.seller_id, data, kind)


def answer_dispute(session: Session, order: Order, text: str, photo_ids: list[uuid.UUID]) -> None:
    """The shop's side, once, while Cartmandu decides."""
    escrow_service.lock_order(session, order.id)  # a decision may be on its way
    issue = _to_answer(session, order)
    issue.answer_photos = evidence.attach(session, order.seller_id, photo_ids)
    issue.answer = text
    issue.answered_at = datetime.now(UTC)
    session.commit()


# --- The decision about a return -----------------------------------------------------------------


def decide_return(
    session: Session,
    order_id: uuid.UUID,
    outcome: ReturnOutcome,
    *,
    actor: escrow_service.Actor,
    reason: str | None,
    idempotency_key: str,
    request_id: str | None = None,
    commit: bool = True,
) -> Order:
    """A seller's or admin's decision on a return: refund (T21, the item is back), reject (T22)
    or escalate to an admin dispute (T23, sellers only). With commit, also sends any refund."""
    if outcome == "reject" and actor.role is ActorRole.SELLER:
        issue = issues.of_kind(session, order_id, IssueKind.RETURN)
        if issue is not None and issue.accepted_at is not None:
            raise ReturnAcceptedError()  # the buyer is sending it back on the shop's word
    target, facts = {
        "refund": (S.REFUNDED, escrow_service.Facts(item_received=True)),
        "reject": (S.COMPLETED, None),
        "escalate": (S.DISPUTED, None),
    }[outcome]
    order = escrow_service.transition(
        session,
        order_id,
        target,
        actor=actor,
        idempotency_key=idempotency_key,
        reason=reason,
        facts=facts,
        request_id=request_id,
        commit=commit,
    )
    if commit:
        session.refresh(order)
        service.send_refund(session, order)
    return order
