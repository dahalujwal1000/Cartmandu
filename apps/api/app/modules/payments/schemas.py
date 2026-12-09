import uuid

from pydantic import BaseModel, Field

from app.modules.payments.models import PaymentStatus


class ConfirmRequest(BaseModel):
    # The query parameters the gateway added to the return URL, passed through unchanged.
    params: dict[str, str] = Field(max_length=20)


class PaymentResult(BaseModel):
    payment_id: uuid.UUID
    checkout_id: uuid.UUID
    checkout_number: str = Field(description="Shown to the buyer, e.g. CM-001001")
    method: str = Field(description="esewa or khalti")
    status: PaymentStatus = Field(
        description="initiated while the gateway has not confirmed either way"
    )
    failure_reason: str | None = Field(
        description=(
            "Why it failed (e.g. cancelled_by_buyer, expired), or "
            "paid_after_cancel_refund_due when it arrived after the orders were cancelled"
        )
    )
