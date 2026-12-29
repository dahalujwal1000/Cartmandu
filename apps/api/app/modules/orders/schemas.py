import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

from app.modules.cart.schemas import CartResponse
from app.modules.catalog.schemas import ImageResponse
from app.modules.checkout.schemas import AddressSnapshot
from app.modules.delivery.schemas import DoorProblemResponse
from app.modules.escrow.service import ActorRole, OrderStatus, PaymentMethod
from app.modules.media.schemas import PrivatePhoto
from app.modules.orders.models import IssueKind, IssueReason

# What a seller or admin does with a return request (ADR 0022).
ReturnOutcome = Literal["refund", "reject", "escalate"]

MAX_PROOF_PHOTOS = 3
ProofIds = Annotated[
    list[uuid.UUID],
    Field(max_length=MAX_PROOF_PHOTOS, description="Uploaded for this order (POST …/photos)"),
]


class OrderItemResponse(BaseModel):
    id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    image: ImageResponse | None
    variant_attributes: dict[str, str]
    unit_price_paisa: int
    quantity: int
    line_total_paisa: int


class OrderEventResponse(BaseModel):
    status: OrderStatus
    at: datetime
    by: ActorRole
    reason: str | None


class PaymentDue(BaseModel):
    """An online payment the buyer can still make for a waiting order (ADR 0009)."""

    amount_paisa: int = Field(
        description="One payment covers every order placed together; for cash on delivery it is "
        "the deposits"
    )
    method: str = Field(description="esewa, khalti, fonepay or connectips")
    pay_by: datetime = Field(description="The orders are cancelled if they are unpaid by then")


class OrderSummary(BaseModel):
    id: uuid.UUID
    number: str = Field(description="Shown to people, e.g. CM-001001-1")
    checkout_id: uuid.UUID
    placed_at: datetime
    status: OrderStatus
    payment_method: PaymentMethod
    seller_id: uuid.UUID
    seller_name: str
    item_count: int
    total_paisa: int
    first_item: OrderItemResponse | None
    pickup: bool = Field(description="Collected at a counter: no rider comes to the door")
    payment_due: PaymentDue | None = Field(
        default=None, description="Set while the order waits for a payment that can still be made"
    )


class RefundResponse(BaseModel):
    state: Literal["sent", "processing", "manual", "failed"] = Field(
        description=(
            "sent: the gateway confirmed it; processing: being retried; manual: the gateway has "
            "no refund API, so it is refunded from the merchant portal; failed: needs support"
        )
    )
    amount_paisa: int
    method: str = Field(description="esewa or khalti")


class ShopAnswer(BaseModel):
    """The shop's side of a dispute, told once (ADR 0042)."""

    text: str
    photos: list[PrivatePhoto]
    at: datetime


class IssueResponse(BaseModel):
    """What was said about an order after delivery. The buyer, the shop and admins see the same."""

    kind: IssueKind
    reason: IssueReason
    details: str
    created_at: datetime
    photos: list[PrivatePhoto] = Field(default_factory=list)
    accepted_at: datetime | None = Field(
        default=None, description="When the shop agreed to take the item back (returns only)"
    )
    accept_note: str = Field(default="", description="How the item goes back, in the shop's words")
    answer: ShopAnswer | None = None
    answer_by: date | None = Field(
        default=None,
        description="The shop's last day (Kathmandu) to answer the return, or once accepted, to "
        "get the item back and refund it. Null when nobody waits for the shop",
    )
    late: bool = Field(default=False, description="That day is over: Cartmandu steps in")


class IssueRequest(BaseModel):
    reason: IssueReason
    details: str = Field(default="", max_length=1000)
    photo_ids: ProofIds = Field(default_factory=list)

    @model_validator(mode="after")
    def _other_needs_details(self) -> "IssueRequest":
        self.details = self.details.strip()
        if self.reason is IssueReason.OTHER and len(self.details) < 10:
            raise ValueError("Describe the problem in a few words.")
        return self


class ExpectedDays(BaseModel):
    earliest_date: date
    latest_date: date


EXPECTED_NOW = Field(
    default=None,
    description="Only when it leaves, or left, too late for the promised days, which stay as "
    "they are in earliest_date and latest_date",
)


class OrderDetail(OrderSummary):
    delivery_code_expires_at: datetime | None = None
    delivery_code_on_page: bool = Field(
        default=False,
        description="No SMS is sent: the buyer opens the code here once the parcel is there",
    )
    door_problem: DoorProblemResponse | None = Field(
        default=None,
        description="Said while the rider is there; the code then stops working (ADR 0044)",
    )
    items: list[OrderItemResponse]
    subtotal_paisa: int
    delivery_fee_paisa: int
    discount_paisa: int
    deposit_paisa: int
    ships_from_district: str
    earliest_date: date
    latest_date: date
    ship_by: date | None = Field(
        default=None,
        description="Last day for the seller to send it (Kathmandu); after it the order is "
        "cancelled with a full refund. Null once it is sent, and for orders from before this rule",
    )
    expected_now: ExpectedDays | None = EXPECTED_NOW
    address: AddressSnapshot
    events: list[OrderEventResponse]
    can_cancel: bool
    refund: RefundResponse | None = Field(
        default=None, description="Money going back through eSewa or Khalti, if any"
    )
    can_return: bool = False
    can_report: bool = False
    return_until: datetime | None = Field(
        default=None, description="Last moment to return or report a problem; null outside it"
    )
    issues: list[IssueResponse] = Field(default_factory=list)
    cash_refund_paisa: int = Field(
        default=0,
        description="Cash-on-delivery money handed back in cash when the item is collected",
    )
    is_gift: bool = False
    gift_message: str | None = Field(default=None, description="Plain text, as typed (N4)")


class OrderLookup(BaseModel):
    number: str = Field(max_length=40, description="As on the order, e.g. CM-001001-1")
    phone: str = Field(max_length=40, description="The mobile number in the delivery address")


class TrackedItem(BaseModel):
    product_slug: str
    name_en: str
    name_ne: str | None
    image: ImageResponse | None
    variant_attributes: dict[str, str]
    quantity: int


class TrackedEvent(BaseModel):
    status: OrderStatus
    at: datetime


class TrackedOrder(BaseModel):
    """Where an order is, for whoever knows its number and phone (ADR 0046). The rider and the
    shop know both, so there are no prices, no name or address, no reasons and no delivery code.
    """

    number: str
    placed_at: datetime
    status: OrderStatus
    payment_method: PaymentMethod
    seller_name: str
    items: list[TrackedItem]
    earliest_date: date
    latest_date: date
    expected_now: ExpectedDays | None = EXPECTED_NOW
    pickup: bool = Field(description="Collected at a counter; which one is not said here")
    events: list[TrackedEvent]


class DeliveryCode(BaseModel):
    """The code to give the rider at the door, where no SMS is sent (ADR 0039)."""

    code: str = Field(description="6 digits; the same ones until the rider asks for a new code")
    expires_at: datetime


class OrderList(BaseModel):
    items: list[OrderSummary]
    next_cursor: str | None


class CancelRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


class Receipt(BaseModel):
    """A printable receipt (M8). Never a tax invoice: no claim of IRD compliance."""

    number: str
    placed_at: datetime
    status: OrderStatus
    payment_method: PaymentMethod
    seller_name: str
    seller_pan: str = Field(description="Synthetic PAN/VAT number")
    seller_vat_registered: bool
    ships_from_district: str
    buyer_name: str
    deliver_to: str = Field(description="Municipality and district only")
    pickup_point: str | None = Field(description="The counter it is collected at, if it is")
    items: list[OrderItemResponse]
    subtotal_paisa: int
    delivery_fee_paisa: int
    discount_paisa: int
    total_paisa: int
    vat_included_paisa: int | None = Field(
        description="VAT-registered sellers: prices include 13% VAT, this much of the total "
        "(total x 13 / 113, rounded half up); null otherwise"
    )
    is_gift: bool = False
    gift_message: str | None = None


class GiftSlipItem(BaseModel):
    name_en: str
    name_ne: str | None
    variant_attributes: dict[str, str]
    quantity: int


class GiftSlip(BaseModel):
    """What goes in a gift parcel (N4): the message and the items, never a price."""

    number: str
    placed_at: datetime
    seller_name: str
    recipient_name: str
    gift_message: str | None
    items: list[GiftSlipItem]


class BuyAgainLine(BaseModel):
    product_slug: str
    name_en: str
    name_ne: str | None
    quantity: int


class BuyAgainMiss(BaseModel):
    product_slug: str
    name_en: str
    name_ne: str | None
    reason: Literal["out_of_stock", "no_seller", "removed", "cart_full"]


class BuyAgainResult(BaseModel):
    """Buy again (N2): what went into the cart at today's offer, and what could not."""

    added: list[BuyAgainLine]
    unavailable: list[BuyAgainMiss]
    cart: CartResponse
