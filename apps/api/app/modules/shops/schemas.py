import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import SellerRecord


class ShopRecord(SellerRecord):
    """Why some orders did not go well. Each order counts once, so the numbers add up."""

    late: int = Field(description="Delivered after the promised last day")
    cancelled: int = Field(description="Ended by the shop, or not sent by its last day")
    returned: int = Field(description="Paid back after a return or a problem")
    poorly_rated: int = Field(description="Rated 1 or 2 stars")


class ShopResponse(BaseModel):
    seller_id: uuid.UUID = Field(description="For 'Message the seller' (N14)")
    slug: str
    name: str
    verified: bool
    pan_vat_number: str | None = Field(
        description="Synthetic in this project. Null until Cartmandu has verified the shop"
    )
    vat_registered: bool = Field(
        description="Known to be registered for VAT; false says only that nobody told us"
    )
    member_since: datetime | None
    ships_from_district: str | None
    rating_average: float | None
    rating_count: int
    orders_completed: int
    record: ShopRecord | None = Field(
        description="Orders of the last 90 days that have ended; null under `record_from` "
        "orders, so a few orders never look like a pattern (ADR 0043)"
    )
    record_from: int
