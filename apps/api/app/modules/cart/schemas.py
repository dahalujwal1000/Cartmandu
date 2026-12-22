import uuid
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.modules.catalog.schemas import ImageResponse

MAX_QUANTITY = 10


class AddItemRequest(BaseModel):
    offer_id: uuid.UUID
    quantity: int = Field(default=1, ge=1, le=MAX_QUANTITY)
    buy_now: bool = Field(
        default=False,
        description="Buy only this now: the line gets exactly this quantity (nothing is added to "
        "it) and is the only one ticked for checkout. The other lines stay in the cart, unticked.",
    )


class UpdateItemRequest(BaseModel):
    """Change a line's quantity, tick or untick it for checkout (N11), or both."""

    quantity: int | None = Field(default=None, ge=1, le=MAX_QUANTITY)
    selected: bool | None = None

    @model_validator(mode="after")
    def _something(self) -> "UpdateItemRequest":
        if self.quantity is None and self.selected is None:
            raise ValueError("give a quantity, selected, or both")
        return self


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
    selected: bool = Field(default=True, description="Ticked for checkout (N11)")


class SavedItemResponse(BaseModel):
    """A line saved for later (N11), priced live like the cart."""

    id: uuid.UUID
    offer_id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    image: ImageResponse | None
    variant_attributes: dict[str, str]
    unit_price_paisa: int
    quantity: int
    available: bool = Field(description="On sale and in stock right now")


class CartSellerGroup(BaseModel):
    seller_id: uuid.UUID
    seller_name: str
    seller_verified: bool
    ships_from_district: str | None
    items: list[CartItemResponse]
    subtotal_paisa: int = Field(description="Ticked lines only")
    delivery_fee_paisa: int = Field(
        description="One shipment per seller: the highest delivery fee among its ticked items, "
        "before any area surcharge (shown at checkout)"
    )


class CartResponse(BaseModel):
    groups: list[CartSellerGroup]
    item_count: int = Field(description="Total quantity across all lines")
    subtotal_paisa: int = Field(description="Ticked lines only, as are the fee and total")
    delivery_fee_paisa: int
    total_paisa: int
    can_checkout: bool = Field(
        description="Has ticked items and none of the ticked items has an issue"
    )
    saved: list[SavedItemResponse] = Field(default_factory=list, description="Saved for later")
