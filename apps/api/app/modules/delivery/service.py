"""Riders, delivery attempts and the delivery code (docs/state-machines.md section 6, ADR 0008).

This module never changes order state itself: it checks the facts (which rider, was the code
right, was the cash collected) and asks `escrow.service` for the transition, in the same
database transaction as its own rows.
"""

import hashlib
import hmac
import logging
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.delivery import repository
from app.modules.delivery.models import (
    CashHandover,
    DeliveryOtp,
    DeliveryTask,
    FailureReason,
    OtpStatus,
    TaskStatus,
)
from app.modules.delivery.schemas import HandoverResponse, RiderCash, RiderCashRow
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Facts, Order, OrderStatus
from app.modules.notifications import service as notifications_service
from app.modules.users import service as users_service

__all__ = [
    "DeliveryTask",
    "FailureReason",
    "OtpStatus",
    "TaskStatus",
]

S = OrderStatus
log = logging.getLogger("app.delivery")

# Orders a seller may hand to a rider: first shipment, or a retry after a failed attempt (T16).
SHIPPABLE = (S.PAID_HELD, S.COD_PENDING, S.FAILED_DELIVERY)


class DeliveryTaskNotFoundError(NotFoundError):
    code = "delivery_task_not_found"
    title = "Delivery not found"


class NoRiderAvailableError(ConflictError):
    code = "no_rider_available"
    title = "No rider is available right now. Try again later."


class TaskNotActiveError(ConflictError):
    code = "delivery_not_active"
    title = "This delivery is already finished"


class NotArrivedError(ConflictError):
    code = "delivery_not_arrived"
    title = "Mark the delivery as arrived first, so the buyer gets a code"


class OtpIncorrectError(DomainError):
    code = "otp_incorrect"
    title = "That code is not right"


class OtpExpiredError(ConflictError):
    code = "otp_expired"
    title = "The code has expired. Send the buyer a new one."


class OtpLockedError(ConflictError):
    code = "otp_locked"
    title = "Too many wrong codes. The order is passed to an admin."


class CashNotCollectedError(DomainError):
    code = "cod_cash_required"
    title = "Collect the cash and tick the box before confirming a cash-on-delivery order"


# --- Sending the code ------------------------------------------------------------------------


class OtpSender(Protocol):
    def send(self, *, phone: str, order_number: str, code: str) -> None: ...


class ConsoleOtpSender:
    """Development stand-in for SMS (AGENTS.md 8.4): writes the code to the API log.

    The code itself is logged only in development and test; elsewhere just the fact it was sent.
    """

    def send(self, *, phone: str, order_number: str, code: str) -> None:
        if get_settings().app_env in ("development", "test"):
            log.info("delivery code for order %s to %s: %s", order_number, phone, code)
        else:  # pragma: no cover - no real environment runs the console sender
            log.info("delivery code sent for order %s", order_number)


def sender() -> OtpSender:
    return ConsoleOtpSender()


def _new_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _hash(task_id: uuid.UUID, code: str) -> str:
    """HMAC with a server secret: a leaked table alone cannot be brute-forced offline."""
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"delivery-otp:{task_id}:{code}".encode(), hashlib.sha256).hexdigest()


# --- Read views ------------------------------------------------------------------------------


@dataclass(frozen=True)
class RiderTask:
    task: DeliveryTask
    order: Order
    otp: DeliveryOtp | None

    @property
    def cod_to_collect_paisa(self) -> int:
        """All a rider may see about money (AGENTS.md 8.1): the cash to take at the door."""
        if self.order.payment_method.prepaid:
            return 0
        return self.order.total_paisa - self.order.deposit_paisa


def rider_tasks(session: Session, rider_id: uuid.UUID) -> list[RiderTask]:
    return [_view(session, t) for t in repository.active_tasks_for_rider(session, rider_id)]


def rider_task(session: Session, rider_id: uuid.UUID, task_id: uuid.UUID) -> RiderTask:
    task = session.get(DeliveryTask, task_id)
    if task is None or task.rider_id != rider_id:
        raise DeliveryTaskNotFoundError()
    return _view(session, task)


def _view(session: Session, task: DeliveryTask) -> RiderTask:
    order = escrow_service.get_order(session, task.order_id)
    assert order is not None  # noqa: S101 - FK guarantees it
    return RiderTask(task, order, repository.get_otp(session, task.id))


def latest_task(session: Session, order_id: uuid.UUID) -> DeliveryTask | None:
    tasks = repository.tasks_for_order(session, order_id)
    return tasks[-1] if tasks else None


# --- Seller hands the parcel to a rider (T7, T9, T16) -----------------------------------------


def ship(
    session: Session,
    order_id: uuid.UUID,
    *,
    actor: Actor,
    idempotency_key: str,
    request_id: str | None = None,
) -> Order:
    """Assign the least busy rider and move the order to SHIPPED, in one transaction.

    The caller has checked the actor may act on this order (seller owns it, or admin).
    """
    order = escrow_service.lock_order(session, order_id)
    if order is None:
        raise escrow_service.OrderNotFoundError()
    key = f"ship:{idempotency_key}"
    new_task: DeliveryTask | None = None
    if order.status in SHIPPABLE:
        previous = len(repository.tasks_for_order(session, order.id))
        rider_id = _pick_rider(session)
        facts = Facts(rider_id=rider_id, delivery_attempts=previous)
        new_task = DeliveryTask(
            order_id=order.id,
            rider_id=rider_id,
            attempt_no=previous + 1,
            status=TaskStatus.ASSIGNED,
        )
    else:
        # Already shipped (a retried request replays below) or not shippable (escrow says 409).
        current = latest_task(session, order.id)
        facts = Facts(rider_id=current.rider_id if current else None)
    order = escrow_service.transition(
        session,
        order.id,
        S.SHIPPED,
        actor=actor,
        idempotency_key=key,
        facts=facts,
        request_id=request_id,
        commit=False,
    )
    if new_task is not None:  # only after escrow accepted the move (T16 caps the attempts)
        session.add(new_task)
    session.commit()
    return order


def _pick_rider(session: Session) -> uuid.UUID:
    """The rider with the fewest open deliveries; ties go to the oldest rider account."""
    riders = users_service.active_rider_ids(session)
    if not riders:
        raise NoRiderAvailableError()
    load = repository.active_load(session, riders)
    return min(riders, key=lambda r: load.get(r, 0))


# --- Rider at the door (T11) -----------------------------------------------------------------


def _locked_task(session: Session, rider_id: uuid.UUID, task_id: uuid.UUID) -> DeliveryTask:
    task = repository.lock_task(session, task_id)
    if task is None or task.rider_id != rider_id:
        raise DeliveryTaskNotFoundError()
    return task


def _rider(rider_id: uuid.UUID) -> Actor:
    return Actor(ActorRole.RIDER, rider_id)


def arrived(
    session: Session,
    rider_id: uuid.UUID,
    task_id: uuid.UUID,
    *,
    request_id: str | None = None,
    now: datetime | None = None,
) -> RiderTask:
    """Issue the buyer's code and move the order to DELIVERED_AWAITING_OTP. Safe to repeat."""
    now = now or datetime.now(UTC)
    task = _locked_task(session, rider_id, task_id)
    if task.status is TaskStatus.ARRIVED:
        return _view(session, task)
    if task.status is not TaskStatus.ASSIGNED:
        raise TaskNotActiveError()
    order = escrow_service.transition(
        session,
        task.order_id,
        S.DELIVERED_AWAITING_OTP,
        actor=_rider(rider_id),
        idempotency_key=f"arrived:{task.id}",
        facts=Facts(rider_id=rider_id),
        request_id=request_id,
        commit=False,
    )
    code = _new_code()
    session.add(
        DeliveryOtp(
            delivery_task_id=task.id,
            code_hash=_hash(task.id, code),
            expires_at=now + timedelta(minutes=get_settings().otp_ttl_minutes),
            status=OtpStatus.ISSUED,
        )
    )
    task.status = TaskStatus.ARRIVED
    task.arrived_at = now
    snapshot = order.checkout.address_snapshot
    point = snapshot.get("pickup_point")
    if point:  # N13: the parcel is at the counter; the buyer collects it with the same code
        notifications_service.pickup_ready(
            session,
            order_id=order.id,
            number=order.number,
            buyer_id=order.buyer_id,
            phone=str(snapshot.get("phone", "")),
            point=str(point.get("name", "")),
        )
    session.commit()
    _send(order, code)  # after commit: never text a code for a change that rolled back
    return _view(session, task)


def code_expiry(session: Session, order_id: uuid.UUID) -> datetime | None:
    """Only expose the expiry to the buyer, never the code or its hash."""
    tasks = repository.tasks_for_order(session, order_id)
    otp = repository.get_otp(session, tasks[-1].id) if tasks else None
    return otp.expires_at if otp else None


def resend(
    session: Session,
    rider_id: uuid.UUID,
    task_id: uuid.UUID,
    *,
    request_id: str | None = None,
    now: datetime | None = None,
) -> RiderTask:
    """A new code (the old one stops working). After the re-issue limit the order is disputed."""
    now = now or datetime.now(UTC)
    settings = get_settings()
    task, otp = _arrived_with_otp(session, rider_id, task_id)
    if otp.reissue_count >= settings.otp_max_reissues:
        _lock(session, task, otp, request_id)
        raise OtpLockedError()
    code = _new_code()
    otp.code_hash = _hash(task.id, code)
    otp.expires_at = now + timedelta(minutes=settings.otp_ttl_minutes)
    otp.reissue_count += 1
    otp.status = OtpStatus.ISSUED
    session.commit()
    order = escrow_service.get_order(session, task.order_id)
    assert order is not None  # noqa: S101
    _send(order, code)
    return _view(session, task)


def _send(order: Order, code: str) -> None:
    phone = str(order.checkout.address_snapshot.get("phone", ""))
    sender().send(phone=phone, order_number=order.number, code=code)


def _arrived_with_otp(
    session: Session, rider_id: uuid.UUID, task_id: uuid.UUID
) -> tuple[DeliveryTask, DeliveryOtp]:
    task = _locked_task(session, rider_id, task_id)
    if task.status is TaskStatus.ASSIGNED:
        raise NotArrivedError()
    if task.status is not TaskStatus.ARRIVED:
        raise TaskNotActiveError()
    otp = repository.lock_otp(session, task.id)
    assert otp is not None  # noqa: S101 - an arrived task always has a code
    return task, otp


def _lock(session: Session, task: DeliveryTask, otp: DeliveryOtp, request_id: str | None) -> None:
    """Code locked: the order goes to an admin (T15). Committed before the error is raised."""
    otp.status = OtpStatus.LOCKED
    task.status = TaskStatus.DISPUTED
    task.finished_at = datetime.now(UTC)
    escrow_service.transition(
        session,
        task.order_id,
        S.DISPUTED,
        actor=escrow_service.SYSTEM,
        idempotency_key=f"otp-locked:{task.id}",
        reason="Delivery code locked after too many wrong attempts or re-issues",
        request_id=request_id,
        commit=False,
    )
    session.commit()


# --- The buyer's code (T13, T15) -------------------------------------------------------------


def verify(
    session: Session,
    rider_id: uuid.UUID,
    task_id: uuid.UUID,
    code: str,
    *,
    cash_collected: bool = False,
    request_id: str | None = None,
    now: datetime | None = None,
) -> RiderTask:
    """Check the buyer's code. Right: COMPLETED and escrow released. Wrong: count it.

    A wrong attempt is committed before the error is raised, so retrying cannot reset it.
    """
    now = now or datetime.now(UTC)
    settings = get_settings()
    task = _locked_task(session, rider_id, task_id)
    if task.status is TaskStatus.DELIVERED:
        return _view(session, task)  # a retried confirmation: already done
    task, otp = _arrived_with_otp(session, rider_id, task_id)
    if otp.status is OtpStatus.EXPIRED or otp.expires_at <= now:
        otp.status = OtpStatus.EXPIRED
        session.commit()
        raise OtpExpiredError()

    order = escrow_service.get_order(session, task.order_id)
    assert order is not None  # noqa: S101
    cod = not order.payment_method.prepaid
    if cod and not cash_collected:
        raise CashNotCollectedError()  # checked first: a forgotten tick must not cost an attempt

    if not hmac.compare_digest(otp.code_hash, _hash(task.id, code)):
        otp.attempts += 1
        if otp.attempts >= settings.otp_max_attempts:
            _lock(session, task, otp, request_id)
            raise OtpLockedError()
        session.commit()
        left = settings.otp_max_attempts - otp.attempts
        raise OtpIncorrectError(f"That code is not right. {left} attempts left.")

    escrow_service.transition(
        session,
        task.order_id,
        S.COMPLETED,
        actor=_rider(rider_id),
        idempotency_key=f"delivered:{task.id}",
        facts=Facts(rider_id=rider_id, otp_verified=True, cod_cash_collected=cod),
        request_id=request_id,
        now=now,
        commit=False,
    )
    otp.status = OtpStatus.VERIFIED
    task.status = TaskStatus.DELIVERED
    task.finished_at = now
    task.cod_collected_paisa = order.total_paisa - order.deposit_paisa if cod else 0
    session.commit()
    return _view(session, task)


# --- Could not deliver (T12, T14) ------------------------------------------------------------


def failed(
    session: Session,
    rider_id: uuid.UUID,
    task_id: uuid.UUID,
    reason: FailureReason,
    *,
    note: str | None = None,
    request_id: str | None = None,
) -> RiderTask:
    """Record why the parcel could not be delivered. The seller may send it again (T16)."""
    task = _locked_task(session, rider_id, task_id)
    if task.status is TaskStatus.FAILED:
        return _view(session, task)
    if task.status not in (TaskStatus.ASSIGNED, TaskStatus.ARRIVED):
        raise TaskNotActiveError()
    note = (note or "").strip() or None
    escrow_service.transition(
        session,
        task.order_id,
        S.FAILED_DELIVERY,
        actor=_rider(rider_id),
        idempotency_key=f"failed:{task.id}",
        reason=f"{reason.value}: {note}" if note else reason.value,
        facts=Facts(rider_id=rider_id),
        request_id=request_id,
        commit=False,
    )
    otp = repository.lock_otp(session, task.id)
    if otp is not None and otp.status is OtpStatus.ISSUED:
        otp.status = OtpStatus.EXPIRED
    task.status = TaskStatus.FAILED
    task.failure_reason = reason
    task.failure_note = note
    task.finished_at = datetime.now(UTC)
    session.commit()
    return _view(session, task)


# --- What an admin sees about delivery (ADR 0011) ------------------------------------------


@dataclass(frozen=True)
class DeliverySummary:
    attempts: int
    rider_id: uuid.UUID
    failure_reason: FailureReason | None
    failure_note: str | None
    wrong_codes: int  # on the last attempt
    reissues: int


def delivery_summaries(
    session: Session, order_ids: list[uuid.UUID]
) -> dict[uuid.UUID, DeliverySummary]:
    """The last delivery attempt of each order that has one."""
    latest: dict[uuid.UUID, DeliveryTask] = {}
    for task in repository.tasks_for_orders(session, order_ids):
        latest[task.order_id] = task  # ordered by attempt, so the last one wins
    otps = repository.otps_for_tasks(session, [t.id for t in latest.values()])
    result = {}
    for order_id, task in latest.items():
        otp = otps.get(task.id)
        result[order_id] = DeliverySummary(
            attempts=task.attempt_no,
            rider_id=task.rider_id,
            failure_reason=task.failure_reason,
            failure_note=task.failure_note,
            wrong_codes=otp.attempts if otp else 0,
            reissues=otp.reissue_count if otp else 0,
        )
    return result


# --- Rider cash (Nepal roadmap N6) --------------------------------------------------------------

CASH_LIMIT_PAISA = 2_000_000  # Rs. 20,000: more than this and the admin page flags the rider


class RiderNotFoundError(NotFoundError):
    code = "rider_not_found"
    title = "That rider does not exist."


class HandoverExceedsCashError(ConflictError):
    code = "handover_exceeds_cash"
    title = "That is more than the cash this rider is carrying."


class HandoverKeyReusedError(ConflictError):
    code = "idempotency_key_reused"
    title = "This request was already used for a different handover. Reload and try again."


def _handover(h: CashHandover) -> HandoverResponse:
    return HandoverResponse(id=h.id, amount_paisa=h.amount_paisa, note=h.note, at=h.created_at)


def cash_in_hand(session: Session, rider_id: uuid.UUID) -> int:
    """Cash collected on the rider's delivered cash-on-delivery orders, less handovers."""
    return repository.collected(session, rider_id) - repository.handed_over(session, rider_id)


def rider_cash(session: Session, rider_id: uuid.UUID) -> RiderCash:
    got = repository.collected(session, rider_id)
    given = repository.handed_over(session, rider_id)
    return RiderCash(
        collected_paisa=got,
        handed_over_paisa=given,
        cash_in_hand_paisa=got - given,
        over_limit=got - given > CASH_LIMIT_PAISA,
        handovers=[_handover(h) for h in repository.recent_handovers(session, rider_id)],
    )


def riders_cash(session: Session) -> list[RiderCashRow]:
    """Every active rider's cash, most cash in hand first."""
    rider_ids = users_service.active_rider_ids(session)
    names = users_service.full_names(session, rider_ids)
    got = repository.collected_by_rider(session)
    given = repository.handed_over_by_rider(session)
    rows = []
    for rider in rider_ids:
        handed, last = given.get(rider, (0, None))
        held = got.get(rider, 0) - handed
        rows.append(
            RiderCashRow(
                rider_id=rider,
                name=names.get(rider, ""),
                collected_paisa=got.get(rider, 0),
                handed_over_paisa=handed,
                cash_in_hand_paisa=held,
                over_limit=held > CASH_LIMIT_PAISA,
                last_handover_at=last,
            )
        )
    return sorted(rows, key=lambda r: (-r.cash_in_hand_paisa, r.name))


def record_handover(
    session: Session,
    *,
    rider_id: uuid.UUID,
    amount_paisa: int,
    note: str | None,
    recorded_by: uuid.UUID,
    idempotency_key: str,
) -> tuple[HandoverResponse, bool]:
    """Record cash a rider handed over. Returns (handover, created); a repeated key returns the
    first handover and creates nothing. Does not commit: the caller audits and commits."""
    if rider_id not in users_service.active_rider_ids(session):
        raise RiderNotFoundError()
    repository.lock_rider_cash(session, rider_id)
    earlier = repository.handover_by_key(session, idempotency_key)
    if earlier is not None:
        if (earlier.rider_id, earlier.amount_paisa) != (rider_id, amount_paisa):
            raise HandoverKeyReusedError()
        return _handover(earlier), False
    if amount_paisa > cash_in_hand(session, rider_id):
        raise HandoverExceedsCashError()
    handover = CashHandover(
        rider_id=rider_id,
        amount_paisa=amount_paisa,
        note=(note or "").strip() or None,
        recorded_by=recorded_by,
        idempotency_key=idempotency_key,
    )
    session.add(handover)
    session.flush()
    return _handover(handover), True
