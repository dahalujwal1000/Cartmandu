"""Admin panel bodies (Phase 3 slice 5, ADR 0011). Money is integer paisa."""

import uuid
from datetime import date, datetime
from typing import Any, Literal, Self

from pydantic import AwareDatetime, BaseModel, Field, field_validator, model_validator

from app.modules.checkout import service as checkout_service
from app.modules.media.schemas import KycDocumentOut
from app.modules.orders.schemas import IssueResponse, OrderItemResponse
from app.modules.reviews import service as reviews_service

VerificationStatus = Literal["pending", "verified", "rejected"]
DisputeOrigin = Literal["at_door", "after_completion", "return_contested", "other"]
ReviewFlag = Literal["failed_delivery", "out_of_attempts", "high_cod_risk"]
AuditEntity = Literal[
    "seller",
    "order",
    "coupon",
    "review",
    "user",
    "ad_campaign",
    "search_synonym",
    "rider",
    "sale_event",
    "festival_look",
    "category",
]
REASON_MIN = 5
REASON_MAX = 500


def _trimmed(value: str | None) -> str | None:
    if value is None:
        return None
    return " ".join(value.split()) or None


class ActivityDay(BaseModel):
    day: date
    placed: int
    delivered: int
    gross_paisa: int


class AdminActivity(BaseModel):
    verified_sellers: int
    users: int
    days: list[ActivityDay]


class AdminOverview(BaseModel):
    pending_sellers: int
    disputes: int
    flagged_orders: int
    held_reviews: int = 0
    returns_waiting: int = 0
    chat_reports: int = 0
    complaints: int = 0
    ledger_problems: int = Field(
        default=0, description="Orders whose money did not add up at the last check"
    )


# --- Sellers ---------------------------------------------------------------------------------


class SellerApplication(BaseModel):
    user_id: uuid.UUID
    business_name: str
    pan_vat_number: str
    ships_from_district: str | None
    full_name: str
    email: str | None
    phone: str | None
    status: VerificationStatus
    registered_at: datetime
    status_changed_at: datetime
    listings: int = Field(description="All the seller's listings")
    listings_shown: int = Field(description="Listings buyers can see")
    kyc_document: KycDocumentOut | None = Field(
        default=None, description="The PAN/VAT certificate on file, if any (N12)"
    )


class SellerCounts(BaseModel):
    pending: int
    verified: int
    rejected: int


class SellerPage(BaseModel):
    items: list[SellerApplication]
    total: int
    counts: SellerCounts
    next_offset: int | None


class SellerDecision(BaseModel):
    decision: Literal["verified", "rejected"]
    reason: str | None = Field(
        default=None,
        max_length=REASON_MAX,
        description="Required to reject: the seller is told why",
    )

    @field_validator("reason")
    @classmethod
    def _trim(cls, value: str | None) -> str | None:
        return _trimmed(value)


class SellerDecisionResult(BaseModel):
    seller: SellerApplication
    changed: bool = Field(description="False when the seller already had this status")
    listings_hidden: int = Field(description="Listings hidden from buyers by a rejection")


# --- Disputes and flagged orders -----------------------------------------------------------


class DeliveryInfo(BaseModel):
    attempts: int
    rider_name: str | None
    rider_phone: str | None = None
    failure_reason: str | None
    failure_note: str | None
    problem: str | None = Field(
        default=None, description="What the buyer found in the parcel at the door (ADR 0044)"
    )
    problem_note: str | None = None
    wrong_codes: int
    code_resends: int


class CaseOrder(BaseModel):
    id: uuid.UUID
    number: str
    placed_at: datetime
    status: str
    payment_method: str
    total_paisa: int
    deposit_paisa: int
    held_paisa: int = Field(description="Money Cartmandu holds for this order now")
    cash_at_door_paisa: int = Field(
        description="Cash the rider was to collect, not yet recorded (COD orders not completed)"
    )
    seller_name: str
    seller_phone: str | None = None
    buyer_name: str
    buyer_phone: str | None = Field(default=None, description="The phone given for the delivery")
    deliver_to_district: str
    items: list[OrderItemResponse]
    since: datetime = Field(description="When the order entered its current status")
    why: str | None = Field(description="The reason recorded with that change")
    delivery: DeliveryInfo | None


class CasePage(BaseModel):
    items: list[CaseOrder]
    total: int
    next_offset: int | None


class DisputeCase(CaseOrder):
    origin: DisputeOrigin
    issue: IssueResponse | None = Field(
        default=None, description="What the buyer said, if they did"
    )
    refund_to_buyer_paisa: int
    release_to_seller_paisa: int = Field(description="After the platform commission")
    commission_paisa: int


class DisputePage(BaseModel):
    items: list[DisputeCase]
    total: int
    next_offset: int | None


class ReturnCase(CaseOrder):
    issue: IssueResponse | None
    refund_to_buyer_paisa: int = Field(description="What a refund gives back to the buyer")


class ReturnPage(BaseModel):
    items: list[ReturnCase]
    total: int
    next_offset: int | None


class FlaggedOrder(CaseOrder):
    flags: list[ReviewFlag]
    risk_level: str | None
    risk_fallback: bool = Field(description="True when the scorer did not answer: medium by rule")
    risk_reasons: list[checkout_service.CodRiskReason] = Field(
        description="What raised the COD risk, strongest first"
    )
    close_action: Literal["refund", "cancel"] | None = Field(
        description="What closing a failed delivery does: refund held money, or cancel"
    )


class FlaggedPage(BaseModel):
    items: list[FlaggedOrder]
    total: int
    next_offset: int | None


class _Reasoned(BaseModel):
    reason: str = Field(min_length=REASON_MIN, max_length=REASON_MAX)

    @field_validator("reason", mode="before")
    @classmethod
    def _trim(cls, value: object) -> object:
        return _trimmed(value) or "" if isinstance(value, str) else value


class DisputeResolution(_Reasoned):
    outcome: Literal["refund", "release"]
    cash_collected: bool = Field(
        default=False,
        description="Release of a COD order disputed at the door: the rider has the cash",
    )


class ReturnResolution(BaseModel):
    outcome: Literal["refund", "reject"]
    reason: str | None = Field(
        default=None, max_length=REASON_MAX, description="Required to reject: the buyer sees it"
    )


class CloseOrder(_Reasoned):
    pass


class DecisionResult(BaseModel):
    order_id: uuid.UUID
    number: str
    status: str
    action: str


# --- Audit log -------------------------------------------------------------------------------


class AuditEntry(BaseModel):
    id: uuid.UUID
    at: datetime
    actor_name: str
    action: str
    entity_type: str
    entity_id: uuid.UUID
    label: str = Field(description="The seller's business name or the order number")
    details: dict[str, Any]


class AuditPage(BaseModel):
    items: list[AuditEntry]
    total: int
    next_offset: int | None


# --- Coupons (ADR 0015) ----------------------------------------------------------------------

CouponKindName = Literal["percent", "fixed"]
MAX_FIXED_PAISA = 10_000_000  # Rs 1,00,000


class CouponIn(BaseModel):
    """A new coupon. Cartmandu pays the discount; it applies to items, never delivery."""

    code: str = Field(
        min_length=4,
        max_length=20,
        description="Letters, digits and hyphens; stored in upper case",
    )
    kind: CouponKindName
    value: int = Field(gt=0, description="Whole percent (1 to 100), or paisa for fixed")
    max_discount_paisa: int | None = Field(default=None, gt=0, le=MAX_FIXED_PAISA)
    min_order_paisa: int = Field(default=0, ge=0, le=100_000_000)
    valid_from: AwareDatetime | None = Field(default=None, description="Defaults to now")
    valid_to: AwareDatetime | None = None
    max_uses: int | None = Field(default=None, gt=0, le=1_000_000)
    once_per_shopper: bool = True
    first_order_only: bool = False

    @field_validator("code")
    @classmethod
    def _code(cls, value: str) -> str:
        code = checkout_service.normalise_code(value)
        if not checkout_service.COUPON_CODE_PATTERN.match(code):
            raise ValueError("use 4 to 20 letters, digits or hyphens, starting and ending with one")
        return code

    @model_validator(mode="after")
    def _rules(self) -> Self:
        if self.kind == "percent" and self.value > 100:
            raise ValueError("a percent coupon is 1 to 100 percent")
        if self.kind == "fixed" and self.value > MAX_FIXED_PAISA:
            raise ValueError("a fixed coupon is at most Rs 1,00,000")
        if self.kind == "fixed" and self.max_discount_paisa is not None:
            raise ValueError("only percent coupons take a maximum discount")
        if self.valid_from and self.valid_to and self.valid_to <= self.valid_from:
            raise ValueError("the end must be after the start")
        return self


class CouponChanges(BaseModel):
    """Only the fields sent change. Send valid_to or max_uses as null to remove the limit."""

    active: bool | None = None
    valid_to: AwareDatetime | None = None
    max_uses: int | None = Field(default=None, gt=0, le=1_000_000)


class CouponOut(BaseModel):
    id: uuid.UUID
    code: str
    kind: CouponKindName
    value: int
    max_discount_paisa: int | None
    min_order_paisa: int
    valid_from: datetime
    valid_to: datetime | None
    max_uses: int | None
    once_per_shopper: bool
    first_order_only: bool
    active: bool
    uses: int = Field(description="Checkouts that used it, not counting ones cancelled unpaid")
    created_at: datetime


class CouponPage(BaseModel):
    items: list[CouponOut]
    total: int
    next_offset: int | None


# --- Held reviews (ADR 0019) -----------------------------------------------------------------


class HeldReviewOut(BaseModel):
    id: uuid.UUID
    product_slug: str
    product_name: str
    author_name: str
    rating: int
    title: str | None
    body: str
    fraud_score: float | None = Field(description="The detector's score, 0 to 1")
    flags: list[reviews_service.ReviewFlagCode]
    created_at: datetime
    edited_at: datetime | None


class HeldReviewPage(BaseModel):
    items: list[HeldReviewOut]
    total: int
    next_offset: int | None


class ReviewDecisionIn(BaseModel):
    decision: Literal["publish", "remove"]
    reason: str | None = Field(
        default=None, max_length=REASON_MAX, description="Required to remove a review"
    )

    @field_validator("reason")
    @classmethod
    def _trim(cls, value: str | None) -> str | None:
        return _trimmed(value)


class ReviewDecisionResult(BaseModel):
    id: uuid.UUID
    status: Literal["published", "hidden"]


# --- Model metrics (AGENTS.md 7: admins see model metrics) -----------------------------------


class ModelMetrics(BaseModel):
    name: str
    version: str
    trained_at: str
    run_id: str | None
    label: str | None = Field(description="The synthetic-data label, when it applies")
    test: dict[str, float] = Field(description="The model's metrics on its test split")
    baseline_test: dict[str, float] = Field(description="Its baseline's, on the same split")


class ModelsOverview(BaseModel):
    available: bool = Field(description="False when the ML service could not be reached")
    models: list[ModelMetrics]


class AdminUserOut(BaseModel):
    id: uuid.UUID
    email: str | None
    phone: str | None
    full_name: str
    role: str
    is_active: bool
    created_at: datetime
    business_name: str | None = None
    two_factor: bool = Field(description="Admins: whether two-step sign-in is on")


class AdminUserPage(BaseModel):
    items: list[AdminUserOut]
    total: int
    next_offset: int | None


class UserStatusIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
