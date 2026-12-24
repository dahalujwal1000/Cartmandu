"""Rider and seller-shipping request and response bodies."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.modules.checkout.schemas import AddressSnapshot
from app.modules.delivery.models import DoorProblem, FailureReason, OtpStatus, TaskStatus


class RiderItem(BaseModel):
    name_en: str
    name_ne: str | None
    variant_attributes: dict[str, str] = Field(description="The size, to check at the door")
    quantity: int


class OtpState(BaseModel):
    status: OtpStatus
    expires_at: datetime
    attempts_left: int
    reissues_left: int
    on_order_page: bool = Field(
        default=False, description="No SMS is sent: the buyer opens the code on the order page"
    )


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
    problem: DoorProblem | None = Field(
        default=None, description="What the buyer found in the parcel: take it back (ADR 0044)"
    )
    problem_note: str | None = Field(default=None, description="In the buyer's words")


class RiderTaskList(BaseModel):
    items: list[RiderTaskResponse]


class VerifyOtpRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")
    cash_collected: bool = False


class FailedRequest(BaseModel):
    reason: FailureReason
    note: str | None = Field(default=None, max_length=300)
    problem: DoorProblem | None = Field(
        default=None,
        description="With `problem_found`, unless the buyer has said it on the order page",
    )


class DoorProblemRequest(BaseModel):
    problem: DoorProblem
    note: str | None = Field(default=None, max_length=300)


class DoorProblemResponse(BaseModel):
    """What the buyer found when they opened the parcel with the rider (ADR 0044)."""

    problem: DoorProblem
    note: str | None = Field(description="In the buyer's words")
    at: datetime
    given_back: bool = Field(description="The rider has taken the parcel back")


# --- Rider cash (Nepal roadmap N6) --------------------------------------------------------------


class HandoverRequest(BaseModel):
    amount_paisa: int = Field(gt=0, le=100_000_000, description="Cash handed over, in paisa")
    note: str | None = Field(default=None, max_length=200)


class HandoverResponse(BaseModel):
    id: uuid.UUID
    amount_paisa: int
    note: str | None
    at: datetime


class RiderCash(BaseModel):
    """The cash a rider carries: collected at the door on delivered orders, less handovers."""

    collected_paisa: int
    handed_over_paisa: int
    cash_in_hand_paisa: int
    over_limit: bool = Field(description="More than the cash a rider should carry (Rs. 20,000)")
    handovers: list[HandoverResponse] = Field(description="Most recent first, at most 20")


class RiderCashRow(BaseModel):
    rider_id: uuid.UUID
    name: str
    collected_paisa: int
    handed_over_paisa: int
    cash_in_hand_paisa: int
    over_limit: bool
    last_handover_at: datetime | None
