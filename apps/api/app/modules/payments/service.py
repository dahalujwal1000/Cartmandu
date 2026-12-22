"""Start gateway payments, act on verified results, time out unpaid ones and refund buyers.

Only escrow changes order state: this module verifies with the gateway, then asks
`escrow.service` to move the orders (T4, T5, T6). See ADR 0006 and ADR 0009.
"""

import logging
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.cart import service as cart_service
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Checkout, Order, OrderStatus, PaymentMethod
from app.modules.payments import qr, repository
from app.modules.payments.gateways import (
    EsewaSandbox,
    Initiation,
    KhaltiSandbox,
    MockGateway,
    PaymentGateway,
    Verification,
)
from app.modules.payments.http import GatewayUnavailable, urllib_client
from app.modules.payments.models import Payment, PaymentPurpose, PaymentStatus

log = logging.getLogger(__name__)

RETURN_PATH = "/checkout/payment"
# Set on a completed payment that arrived for orders no longer waiting; a refund follows.
REFUND_DUE = "paid_after_cancel_refund_due"
MANUAL_REFUND = "manual_refund_required"
RETRY_REFUND = "refund_retry"
# A payment the gateway still calls pending is re-checked this often after its orders time out,
# and given up as abandoned after a day (provider links expire within an hour).
RECHECK_EVERY = timedelta(minutes=10)
ABANDON_AFTER = timedelta(hours=24)


class PaymentNotFoundError(NotFoundError):
    code = "payment_not_found"
    title = "Payment not found"


class PaymentMethodUnavailableError(ConflictError):
    code = "payment_method_unavailable"
    title = "This payment method is not available"


class DuplicateGatewayTransactionError(ConflictError):
    code = "duplicate_gateway_transaction"
    title = "This gateway transaction was already used"


class PaymentGatewayUnavailableError(DomainError):
    status_code = 503
    code = "payment_gateway_unavailable"
    title = "The payment service could not be reached. Try again in a moment."


# Every prepaid method, in the order checkout offers them.
ONLINE_METHODS = (
    PaymentMethod.ESEWA,
    PaymentMethod.KHALTI,
    PaymentMethod.FONEPAY,
    PaymentMethod.CONNECTIPS,
)


def gateway_for(method: PaymentMethod) -> PaymentGateway | None:
    """The configured adapter for a prepaid method, or None when the method is switched off."""
    settings = get_settings()
    mode = {
        PaymentMethod.ESEWA: settings.esewa_mode,
        PaymentMethod.KHALTI: settings.khalti_mode,
        PaymentMethod.FONEPAY: settings.fonepay_mode,
        PaymentMethod.CONNECTIPS: settings.connectips_mode,
    }
    chosen = mode.get(method)
    if chosen == "mock":
        return MockGateway(method, settings.web_base_url)
    if chosen != "sandbox":
        return None
    http = urllib_client(settings.gateway_timeout_seconds)
    if method is PaymentMethod.ESEWA:
        return EsewaSandbox(settings.esewa_merchant_code, settings.esewa_secret_key, http)
    if settings.khalti_key_configured:
        return KhaltiSandbox(settings.khalti_secret_key, settings.web_base_url, http)
    return None  # Khalti sandbox needs the merchant's own test key


def is_available(method: PaymentMethod) -> bool:
    return method is PaymentMethod.COD or gateway_for(method) is not None


def return_url(payment_id: uuid.UUID) -> str:
    """The web page the gateway sends the buyer back to; it confirms this payment."""
    return f"{get_settings().web_base_url.rstrip('/')}{RETURN_PATH}/{payment_id}"


def _description(checkout: Checkout) -> str:
    return f"Cartmandu order CM-{checkout.number:06d}"


# --- Starting payments ------------------------------------------------------------------------


def start(session: Session, checkout: Checkout) -> Initiation:
    """Open a prepaid payment for the whole checkout. Does not commit."""
    return _open(
        session, checkout, checkout.payment_method, PaymentPurpose.PREPAID, checkout.total_paisa
    )


def start_deposit(session: Session, checkout: Checkout, method: PaymentMethod) -> Initiation:
    """Open one payment for the COD deposits of every order in the checkout. Does not commit."""
    amount = sum(o.deposit_paisa for o in checkout.orders)
    return _open(session, checkout, method, PaymentPurpose.DEPOSIT, amount)


def _open(
    session: Session,
    checkout: Checkout,
    method: PaymentMethod,
    purpose: PaymentPurpose,
    amount_paisa: int,
) -> Initiation:
    gateway = gateway_for(method)
    if gateway is None:
        raise PaymentMethodUnavailableError()
    payment = Payment(
        checkout_id=checkout.id,
        gateway=method.value,
        mode=gateway.mode,
        purpose=purpose,
        status=PaymentStatus.INITIATED,
        amount_paisa=amount_paisa,
    )
    session.add(payment)
    session.flush()
    return _initiate(gateway, payment, checkout)


def _initiate(gateway: PaymentGateway, payment: Payment, checkout: Checkout) -> Initiation:
    try:
        initiation = gateway.initiate(
            payment, return_url=return_url(payment.id), description=_description(checkout)
        )
    except GatewayUnavailable as exc:
        log.warning("payment %s could not be started: %s", payment.id, exc)
        raise PaymentGatewayUnavailableError() from exc
    if initiation.record:
        payment.raw_response = {**(payment.raw_response or {}), "initiation": initiation.record}
    return initiation


def resume(session: Session, checkout: Checkout) -> Initiation | None:
    """The redirect for a checkout still waiting to be paid (for a retried "Place order").

    A provider page that is still valid (Khalti) is reused, so the buyer cannot end up with two
    live payment links for one checkout; otherwise the payment is started again.
    """
    payment = repository.latest_open(session, checkout.id)
    if payment is None:
        return None
    gateway = gateway_for(PaymentMethod(payment.gateway))
    if gateway is None:
        return None
    stored = (payment.raw_response or {}).get("initiation") or {}
    if stored.get("payment_url") and not _expired(stored.get("expires_at")):
        return Initiation(url=str(stored["payment_url"]))
    initiation = _initiate(gateway, payment, checkout)
    session.commit()
    return initiation


@dataclass(frozen=True)
class Due:
    """What a buyer still has to pay online for a checkout, and until when."""

    amount_paisa: int
    method: str
    pay_by: datetime


def due(session: Session, checkout_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, Due]:
    """The payments buyers can still make, by checkout. Past the timeout there are none: the
    sweep is about to cancel those orders."""
    if not checkout_ids:
        return {}
    timeout = timedelta(minutes=get_settings().payment_timeout_minutes)
    payments = repository.open_for_checkouts(session, checkout_ids, datetime.now(UTC) - timeout)
    return {
        p.checkout_id: Due(p.amount_paisa, p.gateway, p.created_at + timeout)
        for p in payments
        if gateway_for(PaymentMethod(p.gateway)) is not None
    }


def pay_again(session: Session, checkout: Checkout) -> Initiation | None:
    """Where to send a buyer who comes back to pay, or None when there is nothing left to pay.

    The provider is asked first. A buyer whose money already arrived (they paid, but never came
    back) goes to the result page, which captures it, instead of paying a second time. A page
    the provider has closed is replaced; one that is still open is used again.
    """
    payment = repository.latest_open(session, checkout.id)
    if payment is None or checkout.id not in due(session, [checkout.id]):
        return None
    gateway = gateway_for(PaymentMethod(payment.gateway))
    if gateway is None:
        return None
    known = _verify(gateway, payment, {})
    if known.status == "completed":
        return Initiation(url=return_url(payment.id))
    if known.status == "pending":
        return resume(session, checkout)
    initiation = _initiate(gateway, payment, checkout)
    session.commit()
    return initiation


def _expired(expires_at: object) -> bool:
    try:
        moment = datetime.fromisoformat(str(expires_at))
    except ValueError:
        return True  # unknown expiry: start a fresh page rather than risk a dead one
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return moment <= datetime.now(UTC) + timedelta(minutes=1)


def get_payment(session: Session, payment_id: uuid.UUID) -> Payment | None:
    return session.get(Payment, payment_id)


# --- Settling payments ------------------------------------------------------------------------


def confirm(
    session: Session,
    payment_id: uuid.UUID,
    params: Mapping[str, str],
    *,
    request_id: str | None = None,
) -> Payment:
    """Verify a returning payment with the gateway, then capture into escrow or cancel.

    Safe to call twice: a payment that is already settled is returned as it is.
    """
    payment = repository.lock(session, payment_id)
    if payment is None:
        raise PaymentNotFoundError()
    if payment.status is not PaymentStatus.INITIATED:
        return payment
    checkout = escrow_service.get_checkout(session, payment.checkout_id)
    gateway = gateway_for(PaymentMethod(payment.gateway))
    if checkout is None or gateway is None:
        raise PaymentMethodUnavailableError()
    result = _verify(gateway, payment, params)
    if result.status == "pending":
        return payment  # the buyer may still be paying; nothing changes yet
    _settle(session, payment, checkout, result, request_id=request_id)
    return payment


def _verify(gateway: PaymentGateway, payment: Payment, params: Mapping[str, str]) -> Verification:
    try:
        return gateway.verify(payment, params)
    except GatewayUnavailable as exc:
        log.warning("payment %s could not be verified: %s", payment.id, exc)
        raise PaymentGatewayUnavailableError() from exc


def _settle(
    session: Session,
    payment: Payment,
    checkout: Checkout,
    result: Verification,
    *,
    request_id: str | None,
) -> None:
    """Record a definite result and move the orders (T4/T5 if paid, T6 if not). Commits."""
    payment.raw_response = {**(payment.raw_response or {}), "verification": result.raw}
    paid = result.status == "completed" and result.amount_paisa == payment.amount_paisa
    if paid:
        payment.status = PaymentStatus.COMPLETED
        payment.gateway_txn_id = result.txn_id
    else:
        payment.status = PaymentStatus.FAILED
        payment.failure_reason = (
            "amount_mismatch" if result.status == "completed" else result.failure_reason
        )
    try:
        session.flush()
    except IntegrityError as exc:
        session.rollback()
        raise DuplicateGatewayTransactionError() from exc

    late = paid and any(o.status is not OrderStatus.PAYMENT_PENDING for o in checkout.orders)
    if late:
        # The buyer paid after an order was cancelled (or timed out). That money was never
        # captured into escrow, so it goes back through the gateway.
        payment.failure_reason = REFUND_DUE
    deposit = payment.purpose is PaymentPurpose.DEPOSIT
    for order in checkout.orders:
        if order.status is not OrderStatus.PAYMENT_PENDING:
            continue
        if paid:
            # A prepaid payment is held in full (T4); a COD deposit confirms the order (T5).
            escrow_service.transition(
                session,
                order.id,
                OrderStatus.COD_PENDING if deposit else OrderStatus.PAID_HELD,
                actor=escrow_service.SYSTEM,
                idempotency_key=f"{payment.gateway}:{result.txn_id}:{order.id}",
                facts=escrow_service.Facts(
                    payment_verified_paisa=order.deposit_paisa if deposit else order.total_paisa
                ),
                request_id=request_id,
                commit=False,
            )
        else:
            _cancel_waiting(session, order, payment, payment.failure_reason, request_id)
    session.commit()
    if late:
        _refund(session, payment, payment.amount_paisa, order_id=None)


def _cancel_waiting(
    session: Session,
    order: Order,
    payment: Payment,
    reason: str | None,
    request_id: str | None,
) -> None:
    """T6: the order was never paid. Escrow releases its stock, and its items go back in the
    cart so the buyer can try again. Does not commit."""
    escrow_service.transition(
        session,
        order.id,
        OrderStatus.CANCELLED,
        actor=escrow_service.SYSTEM,
        idempotency_key=f"payment-unpaid:{payment.id}:{order.id}",
        reason=reason,
        request_id=request_id,
        commit=False,
    )
    cart_service.put_back(
        session,
        {item.offer_id: item.quantity for item in order.items},
        user_id=order.checkout.buyer_id,
        guest_token_hash=order.checkout.guest_token_hash,
    )


# --- Timing out unpaid payments (T6 by system) ------------------------------------------------


@dataclass
class SweepReport:
    checked: int = 0
    captured: int = 0
    failed: int = 0
    orders_timed_out: int = 0
    abandoned: int = 0
    unreachable: int = 0
    refunds_retried: int = 0


def expire_stale(session: Session, now: datetime | None = None) -> SweepReport:
    """Check payments still open past the timeout once more with their gateway, then settle.

    Paid: captured as usual (or refunded if its orders were already cancelled). Failed: the
    orders are cancelled (T6). Still pending or unreachable: the orders are cancelled with
    reason `payment_timeout` so their stock returns, while the payment stays open and is
    re-checked every 10 minutes, so a late payment is still found and refunded; after a day it
    is marked abandoned. Also retries refunds that could not reach the gateway. Commits.
    """
    now = now or datetime.now(UTC)
    report = SweepReport()
    cutoff = now - timedelta(minutes=get_settings().payment_timeout_minutes)
    for payment_id in repository.stale_open_ids(session, cutoff, now - RECHECK_EVERY):
        payment = repository.lock(session, payment_id, skip_locked=True)
        if payment is None or payment.status is not PaymentStatus.INITIATED:
            session.rollback()
            continue
        report.checked += 1
        _expire_one(session, payment, now, report)
    for refund_id in repository.refunds_to_retry_ids(session, now - RECHECK_EVERY):
        _retry_refund(session, refund_id)
        report.refunds_retried += 1
    for payment_id in repository.refund_due_without_refund_ids(session, REFUND_DUE):
        late = session.get(Payment, payment_id)
        if late is not None:
            _refund(session, late, late.amount_paisa, order_id=None)
            report.refunds_retried += 1
    return report


def _expire_one(session: Session, payment: Payment, now: datetime, report: SweepReport) -> None:
    checkout = escrow_service.get_checkout(session, payment.checkout_id)
    if checkout is None:
        session.rollback()
        return
    gateway = gateway_for(PaymentMethod(payment.gateway))
    result: Verification | None = None
    if gateway is not None:
        try:
            result = gateway.verify(payment, {})
        except GatewayUnavailable as exc:
            log.warning("timed-out payment %s could not be checked: %s", payment.id, exc)
            report.unreachable += 1
    if result is not None and result.status != "pending":
        _settle(session, payment, checkout, result, request_id=None)
        report.captured += payment.status is PaymentStatus.COMPLETED
        report.failed += payment.status is PaymentStatus.FAILED
        return
    for order in checkout.orders:
        if order.status is OrderStatus.PAYMENT_PENDING:
            _cancel_waiting(session, order, payment, "payment_timeout", None)
            report.orders_timed_out += 1
    if now - payment.created_at >= ABANDON_AFTER:
        payment.status = PaymentStatus.FAILED
        payment.failure_reason = "abandoned"
        report.abandoned += 1
    else:
        # Touch the row so the next check waits RECHECK_EVERY (updated_at moves).
        payment.raw_response = {**(payment.raw_response or {}), "last_check": now.isoformat()}
    session.commit()


# --- Refunds ----------------------------------------------------------------------------------


def refund_order(session: Session, order: Order) -> Payment | None:
    """Send back through the gateway what escrow just returned to the buyer (T8, T10b). Commits.

    Called after escrow moved the order to REFUNDED. Prepaid orders get their total back; COD
    orders get their deposit. Nothing happens if the order was never paid online, or if a
    refund for it already exists.
    """
    deposit = order.payment_method is PaymentMethod.COD
    purpose = PaymentPurpose.DEPOSIT if deposit else PaymentPurpose.PREPAID
    original = repository.completed_for_checkout(session, order.checkout_id, purpose)
    amount = order.deposit_paisa if deposit else order.total_paisa
    if original is None or amount <= 0 or repository.refund_for_order(session, order.id):
        return None
    return _refund(session, original, amount, order_id=order.id)


def _refund(
    session: Session, original: Payment, amount_paisa: int, *, order_id: uuid.UUID | None
) -> Payment:
    """Record a refund, then ask the gateway for it. Commits before and after the call."""
    refund = Payment(
        checkout_id=original.checkout_id,
        order_id=order_id,
        gateway=original.gateway,
        mode=original.mode,
        purpose=PaymentPurpose.REFUND,
        status=PaymentStatus.INITIATED,
        amount_paisa=amount_paisa,
        raw_response={"refund_of": str(original.id)},
    )
    session.add(refund)
    session.commit()
    _ask_gateway_to_refund(session, refund, original)
    return refund


def _retry_refund(session: Session, refund_id: uuid.UUID) -> None:
    refund = repository.lock(session, refund_id, skip_locked=True)
    if refund is None or refund.failure_reason != RETRY_REFUND:
        session.rollback()
        return
    original = session.get(Payment, uuid.UUID(str((refund.raw_response or {})["refund_of"])))
    if original is None:
        session.rollback()
        return
    _ask_gateway_to_refund(session, refund, original)


def _ask_gateway_to_refund(session: Session, refund: Payment, original: Payment) -> None:
    gateway = gateway_for(PaymentMethod(original.gateway))
    if gateway is None or gateway.mode != original.mode:
        # Switched off (or changed mode) since the payment: only a person can refund it now.
        refund.failure_reason = MANUAL_REFUND
        session.commit()
        return
    try:
        outcome = gateway.refund(original, refund.amount_paisa)
    except GatewayUnavailable as exc:
        log.warning("refund %s could not reach the gateway: %s", refund.id, exc)
        refund.failure_reason = RETRY_REFUND  # the sweep tries again
        session.commit()
        return
    refund.raw_response = {**(refund.raw_response or {}), "outcome": outcome.raw}
    if outcome.status == "completed":
        refund.status = PaymentStatus.COMPLETED
        refund.failure_reason = None
    elif outcome.status == "manual":
        refund.failure_reason = MANUAL_REFUND
    else:
        refund.status = PaymentStatus.FAILED
        refund.failure_reason = outcome.failure_reason
    session.commit()


@dataclass(frozen=True)
class RefundState:
    """What the buyer should be told about money going back to them for one order."""

    state: Literal["sent", "processing", "manual", "failed"]
    amount_paisa: int
    method: str


def refund_state(session: Session, order: Order) -> RefundState | None:
    """The gateway refund for this order, or for a payment that arrived after it was cancelled."""
    refund = repository.refund_for_order(session, order.id)
    if refund is None and order.status is OrderStatus.CANCELLED:
        whole = repository.refunds_for_checkout(session, order.checkout_id)
        refund = next((r for r in whole if r.order_id is None), None)
    if refund is None:
        return None
    if refund.status is PaymentStatus.COMPLETED:
        state: Literal["sent", "processing", "manual", "failed"] = "sent"
    elif refund.status is PaymentStatus.FAILED:
        state = "failed"
    elif refund.failure_reason == MANUAL_REFUND:
        state = "manual"
    else:
        state = "processing"
    return RefundState(state, refund.amount_paisa, refund.gateway)


# --- Fonepay QR (Nepal roadmap N5) --------------------------------------------------------------


class QrNotAvailableError(NotFoundError):
    code = "qr_not_available"
    title = "This payment has no QR code."


def qr_code(session: Session, payment_id: uuid.UUID) -> str:
    """The SVG QR code of a Fonepay payment that is still waiting: it opens the mock page."""
    payment = get_payment(session, payment_id)
    gateway = gateway_for(PaymentMethod.FONEPAY)
    if (
        payment is None
        or payment.gateway != PaymentMethod.FONEPAY.value
        or payment.status is not PaymentStatus.INITIATED
        or gateway is None
    ):
        raise QrNotAvailableError()
    checkout = escrow_service.get_checkout(session, payment.checkout_id)
    if checkout is None:
        raise QrNotAvailableError()
    started = gateway.initiate(
        payment, return_url=return_url(payment.id), description=_description(checkout)
    )
    return qr.qr_svg(started.url)
