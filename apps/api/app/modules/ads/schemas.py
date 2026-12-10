import uuid
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ProductSummary


class AdCreative(BaseModel):
    campaign_id: uuid.UUID
    brand: str
    headline: str
    sub: str
    cta: str
    href: str
    image_url: str | None
    image_alt: str | None
    bg: str
    fg: str
    audience: str = Field(description="For 'Why this ad?': the area the advertiser chose")
    token: str = Field(description="Signed; send back with POST /ads/events")


class HouseAd(BaseModel):
    """Cartmandu's own promotion: labelled 'From Cartmandu', never 'Ad'."""

    headline: str
    sub: str
    cta: str
    href: str


class SponsoredProduct(BaseModel):
    product: ProductSummary
    brand: str
    audience: str
    campaign_id: uuid.UUID
    token: str


class BrandRow(BaseModel):
    creative: AdCreative
    shop_slug: str | None
    products: list[ProductSummary]


class HomeAds(BaseModel):
    promo: HouseAd | None
    leaderboard: list[AdCreative] = Field(max_length=3)
    sponsored: list[SponsoredProduct] = Field(max_length=2)
    split_paid: AdCreative | None
    split_house: HouseAd | None
    brand_row: BrandRow | None


class AdEventIn(BaseModel):
    token: str = Field(min_length=10, max_length=400)
    kind: Literal["impression", "click"]


class AdCampaignStats(BaseModel):
    id: uuid.UUID
    brand: str
    slot: str
    is_house: bool
    active: bool
    bid_paisa: int
    daily_budget_paisa: int | None
    impressions: int
    clicks: int
    billable_clicks: int
    spend_paisa: int = Field(description="Billable clicks times the bid; reported, never charged")
