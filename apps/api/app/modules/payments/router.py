"""The buyer comes back from the gateway; the server verifies the payment before anything moves."""

import uuid

from fastapi import APIRouter, Depends, Request, Response

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import CurrentShopper
from app.modules.escrow import service as escrow_service
from app.modules.orders import service as orders_service
from app.modules.payments import service
from app.modules.payments.models import PaymentStatus
from app.modules.payments.schemas import ConfirmRequest, PaymentResult
from app.modules.payments.unpaid import unpaid_items

router = APIRouter(prefix="/payments", tags=["payments"])
confirm_limiter = RateLimiter("payment-confirm", limit=20, window_seconds=60)
qr_limiter = RateLimiter("payment-qr", limit=30, window_seconds=60)


@router.post(
    "/{payment_id}/confirm",
    dependencies=[Depends(confirm_limiter.dependency())],
    summary="Verify a returning payment with the gateway; capture into escrow or cancel",
    responses={503: {"description": "The gateway could not be reached; nothing changed"}},
)
def confirm_payment(
    payment_id: uuid.UUID,
    payload: ConfirmRequest,
    shopper: CurrentShopper,
    session: DbSession,
    request: Request,
) -> PaymentResult:
    payment = service.get_payment(session, payment_id)
    checkout = escrow_service.get_checkout(session, payment.checkout_id) if payment else None
    if payment is None or checkout is None or not orders_service.owns_checkout(shopper, checkout):
        raise service.PaymentNotFoundError()
    payment = service.confirm(
        session, payment_id, payload.params, request_id=request.state.request_id
    )
    return PaymentResult(
        payment_id=payment.id,
        checkout_id=payment.checkout_id,
        checkout_number=f"CM-{checkout.number:06d}",
        method=payment.gateway,
        status=payment.status,
        failure_reason=payment.failure_reason,
        unpaid_items=unpaid_items(session, shopper, checkout)
        if payment.status is PaymentStatus.FAILED
        else [],
    )


@router.get(
    "/{payment_id}/qr",
    dependencies=[Depends(qr_limiter.dependency())],
    summary="The Fonepay mock QR code (SVG) for a payment that is still waiting (N5)",
    response_class=Response,
    responses={200: {"content": {"image/svg+xml": {}}, "description": "An SVG QR code"}},
)
def payment_qr(payment_id: uuid.UUID, shopper: CurrentShopper, session: DbSession) -> Response:
    payment = service.get_payment(session, payment_id)
    checkout = escrow_service.get_checkout(session, payment.checkout_id) if payment else None
    if payment is None or checkout is None or not orders_service.owns_checkout(shopper, checkout):
        raise service.PaymentNotFoundError()  # never confirm another buyer's payment exists
    svg = service.qr_code(session, payment_id)
    return Response(
        content=svg,
        media_type="image/svg+xml",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
