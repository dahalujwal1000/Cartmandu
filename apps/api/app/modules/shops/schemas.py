import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class ShopRate(BaseModel):
    value: float = Field(description="0 to 1")
    out_of: int = Field(description="Orders it is computed from")


class ShopResponse(BaseModel):
    seller_id: uuid.UUID = Field(description="For 'Message the seller' (N14)")
    slug: str
    name: str
    verified: bool
    member_since: datetime | None
    ships_from_district: str | None
    rating_average: float | None
    rating_count: int
    orders_completed: int
    cancellation_rate: ShopRate | None = Field(
        description="Last 90 days, cancelled by the seller or after failed deliveries; null "
        "under 10 orders, so small numbers are not shown as rates"
    )
    on_time_rate: ShopRate | None = Field(
        description="Last 90 days, delivered by the promised date; null under 10 deliveries"
    )
