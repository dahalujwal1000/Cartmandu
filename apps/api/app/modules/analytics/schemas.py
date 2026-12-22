"""Seller analytics response bodies (Nepal roadmap N16)."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


class ProductStats(BaseModel):
    product_slug: str
    name: str
    views: int = Field(description="Product page opened (all shoppers, every seller's offer)")
    cart_adds: int = Field(description="This seller's offer added to a cart")
    orders: int
    units: int
    revenue_paisa: int = Field(description="Item prices of those orders; delivery not included")
    conversion: float | None = Field(description="Orders per view; null with no views")
    return_rate: float | None = Field(
        description="Orders the buyer asked to return; null with no orders"
    )


class DayStats(BaseModel):
    """One Kathmandu day, all of the seller's products together."""

    day: date
    views: int
    cart_adds: int
    orders: int = Field(description="Orders placed that day")
    revenue_paisa: int


class SellerAnalytics(BaseModel):
    days: Literal[7, 30]
    rows: list[ProductStats] = Field(description="Most orders first, then most views")
    totals: ProductStats
    daily: list[DayStats] = Field(
        description="Every day of the window, oldest first, quiet days as zeros; adds up to totals"
    )
