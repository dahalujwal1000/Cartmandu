import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ImageResponse
from app.modules.checkout.schemas import AddressSnapshot
from app.modules.escrow.service import ActorRole, OrderStatus, PaymentMethod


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


class RefundResponse(BaseModel):
    state: Literal["sent", "processing", "manual", "failed"] = Field(
        description=(
            "sent: the gateway confirmed it; processing: being retried; manual: the gateway has "
            "no refund API, so it is refunded from the merchant portal; failed: needs support"
        )
    )
    amount_paisa: int
    method: str = Field(description="esewa or khalti")


class OrderDetail(OrderSummary):
    items: list[OrderItemResponse]
    subtotal_paisa: int
    delivery_fee_paisa: int
    discount_paisa: int
    deposit_paisa: int
    ships_from_district: str
    earliest_date: date
    latest_date: date
    address: AddressSnapshot
    events: list[OrderEventResponse]
    can_cancel: bool
    refund: RefundResponse | None = Field(
        default=None, description="Money going back through eSewa or Khalti, if any"
    )


class OrderList(BaseModel):
    items: list[OrderSummary]
    next_cursor: str | None


class CancelRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=300)
