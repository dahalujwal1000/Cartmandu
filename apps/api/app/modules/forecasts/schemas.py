from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ImageResponse


class RestockItem(BaseModel):
    offer_id: UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    variant_attributes: dict[str, str]
    image: ImageResponse | None
    stock: int
    sold_last_7_days: int = Field(description="Units ordered in the last 7 full days")
    forecast_units: float | None = Field(
        description="Expected units over the next horizon_days; null before the first forecast"
    )
    days_of_cover: float | None = Field(description="Days the stock lasts at the forecast rate")
    restock_needed: bool = Field(
        description="Stock is below the reorder point of a forecast from the latest run; never "
        "true for a forecast left over from an earlier run (AGENTS.md 9.5)"
    )
    suggested_quantity: int = Field(description="Units to order now; 0 unless restock_needed")
    computed_at: datetime | None
    stale: bool = Field(description="The forecast is from an earlier run: shown, but no alert")


class RestockPage(BaseModel):
    items: list[RestockItem]
    alerts: int
    horizon_days: int
    lead_time_days: int
    last_run: datetime | None = Field(description="When the newest forecast shown was made")
    model_version: str | None
