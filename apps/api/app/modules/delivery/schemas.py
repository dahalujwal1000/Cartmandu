"""Rider and seller-shipping request and response bodies."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.modules.checkout.schemas import AddressSnapshot
from app.modules.delivery.models import FailureReason, OtpStatus, TaskStatus


class RiderItem(BaseModel):
    name_en: str
    name_ne: str | None
    quantity: int


class OtpState(BaseModel):
    status: OtpStatus
    expires_at: datetime
    attempts_left: int
    reissues_left: int


class RiderTaskResponse(BaseModel):
    """What a rider needs at the door. No prices: only the cash to collect (AGENTS.md 8.1)."""

    id: uuid.UUID
    order_id: uuid.UUID
    order_number: str
    attempt_no: int
    status: TaskStatus
    payment_method: str
    cod_to_collect_paisa: int
    address: AddressSnapshot
    items: list[RiderItem]
    ships_from_district: str
    otp: OtpState | None


class RiderTaskList(BaseModel):
    items: list[RiderTaskResponse]


class VerifyOtpRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")
    cash_collected: bool = False


class FailedRequest(BaseModel):
    reason: FailureReason
    note: str | None = Field(default=None, max_length=300)
