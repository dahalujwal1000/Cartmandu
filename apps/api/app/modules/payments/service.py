"""Start gateway payments and act on verified results by asking escrow to move the orders."""

import uuid
from collections.abc import Mapping

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, NotFoundError
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Checkout, OrderStatus, PaymentMethod
from app.modules.payments import repository
from app.modules.payments.gateways import Initiation, MockGateway, PaymentGateway
from app.modules.payments.models import Payment, PaymentPurpose, PaymentStatus

RETURN_PATH = "/checkout/payment"
# Set on a completed payment that arrived for orders no longer waiting: refund it (slice 3).
REFUND_DUE = "paid_after_cancel_refund_due"


class PaymentNotFoundError(NotFoundError):
    code = "payment_not_found"
    title = "Payment not found"


class PaymentMethodUnavailableError(ConflictError):
    code = "payment_method_unavailable"
    title = "This payment method is not available"


class DuplicateGatewayTransactionError(ConflictError):
    code = "duplicate_gateway_transaction"
    title = "This gateway transaction was already used"


def gateway_for(method: PaymentMethod) -> PaymentGateway | None:
    """The configured adapter for a prepaid method, or None when the method is switched off."""
    settings = get_settings()
    mode = {PaymentMethod.ESEWA: settings.esewa_mode, PaymentMethod.KHALTI: settings.khalti_mode}
    if mode.get(method) == "mock":
        return MockGateway(method, settings.web_base_url)
    # The eSewa and Khalti sandbox adapters arrive next; until then "sandbox" means unavailable.
    return None


def is_available(method: PaymentMethod) -> bool:
    return method is PaymentMethod.COD or gateway_for(method) is not None


def _return_url() -> str:
    return get_settings().web_base_url.rstrip("/") + RETURN_PATH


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
    return gateway.initiate(payment, return_url=_return_url())


def resume(session: Session, checkout: Checkout) -> Initiation | None:
    """The redirect for a checkout still waiting to be paid (for a retried "Place order")."""
    payment = repository.latest_open(session, checkout.id)
    if payment is None:
        return None
    gateway = gateway_for(PaymentMethod(payment.gateway))
    if gateway is None:
        return None
    return gateway.initiate(payment, return_url=_return_url())


def get_payment(session: Session, payment_id: uuid.UUID) -> Payment | None:
    return session.get(Payment, payment_id)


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

    result = gateway.verify(payment, params)
    if result.status == "pending":
        return payment  # the buyer may still be paying; nothing changes yet
    payment.raw_response = result.raw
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

    if paid and any(o.status is not OrderStatus.PAYMENT_PENDING for o in checkout.orders):
        # The buyer paid after an order was cancelled (or timed out). That money was never
        # captured into escrow, so it must go back through the gateway: flag it for refund.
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
            escrow_service.transition(
                session,
                order.id,
                OrderStatus.CANCELLED,
                actor=escrow_service.SYSTEM,
                idempotency_key=f"payment-failed:{payment.id}:{order.id}",
                reason=payment.failure_reason,
                request_id=request_id,
                commit=False,
            )
    session.commit()
    return payment
