"""What the shop wears for a festival, and what it suggests buying for it (ADR 0038)."""

import uuid
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ProductSummary, SaleTheme

ShopLook = Literal["calendar", SaleTheme]


class FestivalLookBody(BaseModel):
    look: ShopLook = Field(
        description="calendar: the festival that is near, if any. A theme: that one until "
        "changed. classic: Cartmandu's own look, no festival."
    )


class FestivalPick(BaseModel):
    product: ProductSummary
    offer_id: uuid.UUID = Field(description="The seller's offer whose price the product shows")
    order_by: date | None = Field(
        description="Last day to order that offer and have it by the day asked for (Kathmandu "
        "calendar). Null when no day was asked for."
    )


class FestivalPicks(BaseModel):
    district: str = Field(description="The district the dates are for")
    items: list[FestivalPick]
