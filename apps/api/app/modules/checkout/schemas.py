import re
import uuid
from datetime import date
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.cart.schemas import CartItemResponse
from app.modules.checkout.locations import DISTRICT_PROVINCE, PROVINCES, Zone, canonical_district
from app.modules.checkout.risk import CodRiskReason

_PHONE_SEPARATORS = re.compile(r"[\s\-()]")
_NEPAL_MOBILE = re.compile(r"^9\d{9}$")
_PROVINCES = {p.name_en.casefold(): p.name_en for p in PROVINCES}

QualityFlag = Literal["missing_ward", "missing_tole", "missing_landmark", "short_landmark"]


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    value = " ".join(value.split())
    return value or None


GIFT_MESSAGE_MAX = 200


class AddressInput(BaseModel):
    """Province → district → municipality → ward → Tole/Chowk → nearest landmark."""

    recipient_name: str = Field(min_length=2, max_length=80)
    phone: str = Field(description="Nepali mobile number, 98XXXXXXXX (synthetic in demos)")
    province: str
    district: str
    municipality: str = Field(min_length=2, max_length=80)
    ward: int | None = Field(default=None, ge=1, le=35)
    tole: str | None = Field(default=None, max_length=80, description="Tole or Chowk")
    landmark: str | None = Field(
        default=None, max_length=120, description="e.g. 'Opposite Bhatbhateni, blue gate'"
    )
    lat: Decimal | None = Field(default=None, ge=Decimal("26.3"), le=Decimal("30.5"))
    lng: Decimal | None = Field(default=None, ge=Decimal("80.0"), le=Decimal("88.3"))

    @field_validator("recipient_name", "municipality", mode="before")
    @classmethod
    def _squash_spaces(cls, value: object) -> object:
        return " ".join(value.split()) if isinstance(value, str) else value

    @field_validator("tole", "landmark", mode="before")
    @classmethod
    def _optional_text(cls, value: object) -> object:
        return _blank_to_none(value) if isinstance(value, str) else value

    @field_validator("phone")
    @classmethod
    def _normalise_phone(cls, value: str) -> str:
        digits = _PHONE_SEPARATORS.sub("", value)
        for prefix in ("+977", "977"):
            if digits.startswith(prefix) and len(digits) == len(prefix) + 10:
                digits = digits[len(prefix) :]
        if not _NEPAL_MOBILE.match(digits):
            raise ValueError("enter a 10-digit mobile number starting with 9")
        return digits

    @model_validator(mode="after")
    def _check_location(self) -> Self:
        province = _PROVINCES.get(self.province.strip().casefold())
        if province is None:
            raise ValueError("unknown province")
        district = canonical_district(self.district)
        if district is None:
            raise ValueError("unknown district")
        if DISTRICT_PROVINCE[district] != province:
            raise ValueError(f"{district} is not in {province} province")
        if (self.lat is None) != (self.lng is None):
            raise ValueError("a map pin needs both latitude and longitude")
        self.province, self.district = province, district
        return self


class SaveAddressRequest(AddressInput):
    is_default: bool = False


class AddressResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    recipient_name: str
    phone: str
    province: str
    district: str
    municipality: str
    ward: int | None
    tole: str | None
    landmark: str | None
    lat: Decimal | None
    lng: Decimal | None
    is_default: bool
    quality_flags: list[QualityFlag] = Field(
        description="Hints for the rider's sake: a missing ward or landmark is allowed but flagged"
    )


class DistrictList(BaseModel):
    name_en: str
    name_ne: str
    districts: list[str]


class LocationsResponse(BaseModel):
    provinces: list[DistrictList]


class OfferEstimate(BaseModel):
    offer_id: uuid.UUID
    zone: Zone
    days_min: int
    days_max: int
    fee_paisa: int
    cod_available: bool


class DeliveryEstimateResponse(BaseModel):
    district: str
    estimates: list[OfferEstimate]


class QuoteRequest(BaseModel):
    """Either a saved address (signed-in buyers) or a typed one (guests, or a one-off)."""

    address_id: uuid.UUID | None = None
    address: AddressInput | None = None
    coupon_code: str | None = Field(default=None, max_length=40, description="As typed")
    # Collect from a pickup point instead of the door (N13): a lower fee per parcel.
    pickup_point_id: uuid.UUID | None = None

    @field_validator("coupon_code")
    @classmethod
    def _code(cls, value: str | None) -> str | None:
        return "".join(value.split()).upper() or None if value is not None else None

    @model_validator(mode="after")
    def _exactly_one(self) -> Self:
        if (self.address_id is None) == (self.address is None):
            raise ValueError("give either address_id or address")
        return self


class PickupPointSnapshot(BaseModel):
    """The pickup point an order is sent to, as it was when the order was placed (N13)."""

    id: uuid.UUID
    name: str
    district: str
    address: str
    opening_hours: str
    phone: str


class AddressSnapshot(AddressInput):
    quality_flags: list[QualityFlag]
    # Set when the buyer collects from a point: the rider takes the parcel there, not here.
    pickup_point: PickupPointSnapshot | None = None


class ShipmentQuote(BaseModel):
    seller_id: uuid.UUID
    seller_name: str
    seller_verified: bool
    ships_from_district: str
    items: list[CartItemResponse]
    subtotal_paisa: int
    delivery_fee_paisa: int
    zone: Zone
    days_min: int
    days_max: int
    earliest_date: date = Field(description="Kathmandu calendar date")
    latest_date: date
    cod_available: bool
    # This shipment's share of the coupon (ADR 0015). The seller is still paid in full.
    discount_paisa: int = 0


PaymentMethod = Literal["cod", "esewa", "khalti", "fonepay", "connectips"]
UnavailableReason = Literal[
    "cod_not_offered", "cod_not_in_area", "coming_soon", "deposit_unavailable"
]
PrepaidMethod = Literal["esewa", "khalti", "fonepay", "connectips"]


class PaymentOption(BaseModel):
    method: PaymentMethod
    available: bool
    reason: UnavailableReason | None = None
    # COD only: paid online now when the order is high risk (ADR 0007); the rest is cash.
    deposit_paisa: int = 0
    # COD with a deposit only: what made the order high risk (ADR 0017), strongest first.
    deposit_reasons: list[CodRiskReason] = []


CouponReason = Literal[
    "not_found",
    "not_started",
    "expired",
    "min_order",
    "used_up",
    "already_used",
    "first_order_only",
]


class CouponResult(BaseModel):
    """What happened to the code the buyer typed. Totals include the discount only if applied."""

    code: str
    applied: bool
    reason: CouponReason | None = None
    discount_paisa: int = 0
    # Set with reason "min_order": the items subtotal the coupon needs.
    min_order_paisa: int | None = None


class CheckoutQuote(BaseModel):
    address: AddressSnapshot
    shipments: list[ShipmentQuote]
    subtotal_paisa: int
    delivery_fee_paisa: int
    discount_paisa: int = 0
    total_paisa: int
    payment_options: list[PaymentOption]
    coupon: CouponResult | None = None


class PlaceOrderRequest(QuoteRequest):
    payment_method: PaymentMethod
    # The total the buyer saw. If prices moved since, nothing is placed (409 price_changed).
    expected_total_paisa: int = Field(ge=0)
    # Required when the COD option asks for a deposit: the gateway that takes it.
    deposit_method: PrepaidMethod | None = None
    # Gift orders (N4): a short message for the recipient; ignored unless gift is true.
    gift: bool = False
    gift_message: str | None = Field(default=None, max_length=GIFT_MESSAGE_MAX + 50)

    @field_validator("gift_message")
    @classmethod
    def _gift_message(cls, value: str | None) -> str | None:
        if value is None:
            return None
        # Keep line breaks; drop other control characters; trim the ends.
        clean = "".join(ch for ch in value if ch == "\n" or ch.isprintable()).strip()
        if len(clean) > GIFT_MESSAGE_MAX:
            raise ValueError(f"at most {GIFT_MESSAGE_MAX} characters")
        return clean or None


class PaymentRedirect(BaseModel):
    """Where to send the buyer to pay. If `form_fields` is set, POST them to `url`."""

    url: str
    form_fields: dict[str, str] = Field(default_factory=dict)


class PlacedOrder(BaseModel):
    id: uuid.UUID
    number: str
    status: str
    seller_name: str
    total_paisa: int


class PlaceOrderResponse(BaseModel):
    checkout_id: uuid.UUID
    number: str = Field(description="Checkout number shown to the buyer, e.g. CM-001001")
    payment_method: PaymentMethod
    total_paisa: int
    deposit_paisa: int = Field(default=0, description="COD deposit to pay online now, if any")
    orders: list[PlacedOrder]
    payment: PaymentRedirect | None = Field(
        default=None,
        description="Set for eSewa and Khalti, or a COD deposit: send the buyer here to pay",
    )
