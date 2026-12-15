import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, Field, field_validator, model_validator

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
    review_status: Literal["pending", "approved", "rejected"] = "approved"
    review_note: str | None = None
    headline: str = ""
    href: str = ""
    advertiser: str | None = Field(default=None, description="The seller's shop; null for house")
    product_slugs: list[str] = []


# --- Seller self-serve (Nepal roadmap N16, ADR 0037) ----------------------------------------------

SellerSlot = Literal["home_leaderboard", "home_grid_sponsored", "home_split_left", "home_brand_row"]
BANNER_SLOTS = ("home_leaderboard", "home_split_left", "home_brand_row")
MIN_BID_PAISA = 500  # Rs. 5 a click
MAX_BID_PAISA = 20_000  # Rs. 200 a click
MAX_DAILY_BUDGET_PAISA = 1_000_000  # Rs. 10,000 a day


def _squash(value: object) -> object:
    return " ".join(value.split()) if isinstance(value, str) else value


class SellerCampaignIn(BaseModel):
    """A seller's campaign. The label (brand) is always the seller's shop name and the link goes
    to their shop or product, so a seller cannot advertise someone else."""

    slot: SellerSlot
    product_slugs: list[str] = Field(min_length=1, max_length=3)
    headline: str = Field(default="", max_length=120)
    sub: str = Field(default="", max_length=200)
    audience: str = Field(min_length=2, max_length=80, description="Shown in 'Why this ad?'")
    bid_paisa: int = Field(ge=MIN_BID_PAISA, le=MAX_BID_PAISA, description="Per billable click")
    daily_budget_paisa: int = Field(le=MAX_DAILY_BUDGET_PAISA)
    ends_at: datetime | None = None

    _squash_text = field_validator("headline", "sub", "audience", mode="before")(_squash)

    @model_validator(mode="after")
    def _rules(self) -> Self:
        if self.daily_budget_paisa < self.bid_paisa:
            raise ValueError("daily_budget_paisa: the daily budget must pay for at least one click")
        if len(set(self.product_slugs)) != len(self.product_slugs):
            raise ValueError("product_slugs: each product once")
        if self.slot == "home_brand_row" and len(self.product_slugs) != 3:
            raise ValueError("product_slugs: a shop row shows exactly three products")
        if self.slot in BANNER_SLOTS and len(self.headline) < 3:
            raise ValueError("headline: a banner needs a headline")
        return self


class AdReviewIn(BaseModel):
    decision: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _reason(self) -> Self:
        if self.decision == "reject" and not (self.note and self.note.strip()):
            raise ValueError("note: say why it was rejected, so the seller can fix it")
        return self
