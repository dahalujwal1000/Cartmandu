import uuid

from pydantic import BaseModel, Field

from app.modules.payments.models import PaymentStatus


class ConfirmRequest(BaseModel):
    # The query parameters the gateway added to the return URL, passed through unchanged.
    params: dict[str, str] = Field(max_length=20)


class PaymentResult(BaseModel):
    payment_id: uuid.UUID
    checkout_id: uuid.UUID
    status: PaymentStatus
    failure_reason: str | None
