import uuid
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ImageResponse

MAX_QUANTITY = 10


class AddItemRequest(BaseModel):
    offer_id: uuid.UUID
    quantity: int = Field(default=1, ge=1, le=MAX_QUANTITY)


class UpdateItemRequest(BaseModel):
    quantity: int = Field(ge=1, le=MAX_QUANTITY)


CartIssue = Literal["unavailable", "out_of_stock", "exceeds_stock"]


class CartItemResponse(BaseModel):
    id: uuid.UUID
    offer_id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    image: ImageResponse | None
    variant_attributes: dict[str, str]
    unit_price_paisa: int
    quantity: int
    line_total_paisa: int
    max_quantity: int = Field(description="Most this line can hold: stock, capped at 10")
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int
    issue: CartIssue | None = Field(
        default=None,
        description="unavailable: withdrawn; out_of_stock; exceeds_stock: lower the quantity",
    )


class CartSellerGroup(BaseModel):
    seller_id: uuid.UUID
    seller_name: str
    seller_verified: bool
    ships_from_district: str | None
    items: list[CartItemResponse]
    subtotal_paisa: int
    delivery_fee_paisa: int = Field(
        description="One shipment per seller: the highest delivery fee among its items, "
        "before any area surcharge (shown at checkout)"
    )


class CartResponse(BaseModel):
    groups: list[CartSellerGroup]
    item_count: int = Field(description="Total quantity across all lines")
    subtotal_paisa: int
    delivery_fee_paisa: int
    total_paisa: int
    can_checkout: bool = Field(description="Has items and none of them has an issue")
