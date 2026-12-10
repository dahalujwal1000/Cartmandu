from datetime import datetime

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ProductSummary


class WishlistItemOut(BaseModel):
    product: ProductSummary
    saved_at: datetime
    price_at_add_paisa: int | None
    wants_stock_alert: bool


class WishlistOut(BaseModel):
    items: list[WishlistItemOut]
    limit: int = Field(description="Most items one shopper can save")


class WishlistChanges(BaseModel):
    wants_stock_alert: bool
