"""Request and response models for the catalogue. All money fields are integer paisa."""

import uuid
from datetime import date, datetime, timedelta
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.modules.catalog.fit import FitSummary


class ProductSort(StrEnum):
    RELEVANCE = "relevance"  # best search match first; same as newest without a query
    NEWEST = "newest"
    VARIED = "varied"  # the newest of each category, then the second newest of each, and so on
    PRICE_ASC = "price_asc"
    PRICE_DESC = "price_desc"
    NAME = "name"
    RATING = "rating"  # highest average first, then most reviews
    DISCOUNT = "discount"  # furthest below the printed price (MRP) first; without one last


class CategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name_en: str
    name_ne: str | None
    product_count: int = Field(
        default=0,
        description="Products in the list of this category; a main category has those of its "
        "subcategories too",
    )
    children: list["CategoryResponse"] = Field(default_factory=list)


class CategoryRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    name_en: str
    name_ne: str | None


class ImageResponse(BaseModel):
    url: str
    thumb: str
    alt: str
    credit_name: str | None = None
    credit_url: str | None = None
    source: str | None = None
    media_id: uuid.UUID | None = Field(default=None, description="Set on uploaded photos")


class ProductSummary(BaseModel):
    """One card in a product list."""

    id: uuid.UUID
    slug: str
    name_en: str
    name_ne: str | None
    brand: str | None
    category: CategoryRef
    best_price_paisa: int | None = Field(
        description="What one unit costs today with delivery: the lowest across sellers in stock, "
        "a running sale price included"
    )
    mrp_paisa: int | None
    offer_count: int
    in_stock: bool
    cod_available: bool
    image: ImageResponse | None
    rating_average: float | None = Field(
        default=None, description="Published reviews, one decimal; null without reviews"
    )
    rating_count: int = 0
    is_local_product: bool = Field(default=False, description="Made in Nepal")
    in_season: bool = Field(
        default=True,
        description="False for what is bought in the other half of the year (a fan in winter)",
    )


class BrandCount(BaseModel):
    brand: str
    count: int


SizeKind = Literal["shoes", "clothes", "waist"]


class SizeGroup(BaseModel):
    kind: SizeKind = Field(description="EU shoes, letters, or the waist of clothes in inches")
    sizes: list[str] = Field(description="Small to large, as the size filter takes them")


class ProductPage(BaseModel):
    items: list[ProductSummary]
    next_cursor: str | None
    brands: list[BrandCount] = Field(
        default_factory=list,
        description="First page only: up to 20 brands in these results (before the brand "
        "filter), most products first",
    )
    sizes: list[SizeGroup] = Field(
        default_factory=list,
        description="First page only: the sizes these results have in stock (before the size "
        "filter)",
    )
    ages: list[str] = Field(
        default_factory=list,
        description='First page only: the ages of children\'s clothes in stock, "2-3 years", '
        "youngest first. The size filter takes them too",
    )
    categories: list[str] = Field(
        default_factory=list,
        description="First page only: slugs of the categories and subcategories that have "
        "products in these results (before the category filter)",
    )
    match: Literal["all", "any", "similar", "none"] = Field(
        default="none",
        description="With a search query: 'all' words matched, or 'any' when no product matched "
        "every word and the results fall back to products matching some of them, "
        "or 'similar' when nothing matched and these only look alike (a bigger misspelling)",
    )
    corrected: str | None = Field(
        default=None,
        description="What these results are for when a word of the search is misspelled: 'shoes' "
        "for 'shose'. Null when the search was read as it was typed",
    )


class SuggestProduct(BaseModel):
    slug: str
    name_en: str
    name_ne: str | None
    category: CategoryRef
    best_price_paisa: int | None
    image: ImageResponse | None


class SuggestResponse(BaseModel):
    query: str
    categories: list[CategoryRef]
    products: list[SuggestProduct]


class OfferSale(BaseModel):
    """The festival sale an offer is in right now (N9)."""

    slug: str
    name_en: str
    name_ne: str | None
    ends_at: datetime | None
    units_left: int = Field(description="Units left at the sale price")


class SellerRecord(BaseModel):
    """How the seller's orders of the last 90 days went (ADR 0043)."""

    orders: int = Field(description="Orders that have ended, without those the buyer ended")
    good: int = Field(description="Came in time, stayed with the buyer, and not rated 1 or 2 stars")


class OfferResponse(BaseModel):
    id: uuid.UUID
    seller_id: uuid.UUID
    seller_slug: str = Field(default="", description="The seller's shop page, /shops/{slug}")
    seller_name: str
    seller_verified: bool
    seller_record: SellerRecord | None = Field(
        default=None, description="Null while the seller has too few orders to tell"
    )
    price_paisa: int
    delivery_fee_paisa: int
    landed_price_paisa: int
    stock: int
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int
    sale_price_paisa: int | None = Field(
        default=None, description="A running festival sale's price, for a line within units_left"
    )
    sale: OfferSale | None = None


class VariantResponse(BaseModel):
    id: uuid.UUID
    sku: str
    attributes: dict[str, str]
    offers: list[OfferResponse] = Field(
        description="Cheapest first, delivery and a running sale price included"
    )


class PricePoint(BaseModel):
    day: date = Field(description="Calendar day in Asia/Kathmandu")
    price_paisa: int = Field(
        description="Lowest regular offer price that day; today also counts a running sale price"
    )


class ProductDetail(BaseModel):
    id: uuid.UUID
    slug: str
    name_en: str
    name_ne: str | None
    brand: str | None
    description: str | None = Field(description="Feature bullets, one per line")
    colour: str | None
    material: str | None
    category: CategoryRef
    parent_category: CategoryRef | None
    mrp_paisa: int | None
    best_price_paisa: int | None
    is_local_product: bool
    images: list[ImageResponse]
    variants: list[VariantResponse]
    price_history: list[PricePoint] = Field(
        description="Last 30 days, one point per day; today's is what a shopper pays now"
    )
    lowest_in_30_days: bool = Field(
        description="Today's lowest price with stock is the lowest of the last 30 days, "
        "and at least 5% less than on 7 or more of them"
    )
    rating_average: float | None = Field(
        default=None, description="Published reviews, one decimal; null without reviews"
    )
    rating_count: int = 0
    fit: FitSummary | None = Field(
        default=None, description="How its sizes fit; null until 3 buyers have said"
    )


class DealItem(BaseModel):
    """A real deal (N8): today's price against the offer's own usual price, never the MRP."""

    product: ProductSummary
    offer_id: uuid.UUID
    seller_name: str
    price_paisa: int
    delivery_fee_paisa: int = Field(description="Not in the prices here; estimated")
    usual_price_paisa: int = Field(description="Median of the daily price over the last 30 days")
    drop_percent: int = Field(description="Whole percent below the usual price, at least 10")


class DealPage(BaseModel):
    items: list[DealItem]
    next_cursor: str | None


# --- Festival sales (N9, ADR 0034) -------------------------------------------------------------

SaleStatus = Literal["upcoming", "running", "ended"]
SALE_NAME_MAX = 80
SALE_MAX_DAYS = 31


Festival = Literal[
    "teej",
    "dashain",
    "tihar",
    "nepali_new_year",
    "holi",
    "chhath",
    "losar",
    "eid",
    "christmas",
    "new_year",
]
SaleTheme = Literal["classic", Festival]  # classic: Cartmandu's own look


def _tidy(value: object) -> object:
    """Before the length check, so a name of spaces only is refused, not saved empty."""
    return " ".join(value.split()) if isinstance(value, str) else value


SaleName = Annotated[str, BeforeValidator(_tidy), Field(min_length=2, max_length=SALE_NAME_MAX)]
# The Nepali name is optional: an empty one means there is none.
SaleNameNe = Annotated[
    Annotated[str, Field(max_length=SALE_NAME_MAX)] | None,
    BeforeValidator(lambda value: _tidy(value) or None),
]


class SaleThemeIn(BaseModel):
    """How shoppers see a sale. A name left out stays as it is."""

    theme: SaleTheme
    name_en: SaleName | None = None
    name_ne: SaleNameNe = None


class SaleEventIn(BaseModel):
    theme: SaleTheme = "classic"
    name_en: SaleName
    name_ne: SaleNameNe = None
    starts_at: AwareDatetime
    ends_at: AwareDatetime

    @model_validator(mode="after")
    def _window(self) -> "SaleEventIn":
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        if self.ends_at - self.starts_at > timedelta(days=SALE_MAX_DAYS):
            raise ValueError(f"a sale runs at most {SALE_MAX_DAYS} days")
        return self


class SaleEventOut(BaseModel):
    theme: SaleTheme
    id: uuid.UUID
    slug: str
    name_en: str
    name_ne: str | None
    starts_at: datetime
    ends_at: datetime = Field(description="When it ends: earlier if an admin ended it")
    status: SaleStatus


class CurrentSaleOut(SaleEventOut):
    available_offers: int = Field(
        description="Offers a buyer can buy in it now: exactly what its sale page lists"
    )


class AdminSaleOut(SaleEventOut):
    offer_count: int
    seller_count: int


class SaleItem(BaseModel):
    product: ProductSummary
    offer_id: uuid.UUID
    seller_name: str
    sale_price_paisa: int
    regular_price_paisa: int
    delivery_fee_paisa: int = Field(description="Not in the prices here; estimated")
    units_left: int


class SalePageOut(BaseModel):
    event: SaleEventOut
    items: list[SaleItem] = Field(description="Biggest saving first")


class SaleOfferIn(BaseModel):
    offer_id: uuid.UUID
    sale_price_paisa: int = Field(gt=0)
    unit_cap: int = Field(ge=1, le=10_000, description="Per size, with all_sizes")
    all_sizes: bool = Field(
        default=False,
        description="Every size of this product that I sell, except the ones in the sale already",
    )


class SellerSaleOffer(BaseModel):
    offer_id: uuid.UUID
    product_slug: str
    product_name: str
    variant_attributes: dict[str, str]
    sale_price_paisa: int
    regular_price_paisa: int
    unit_cap: int
    units_sold: int


class SellerSaleOut(BaseModel):
    event: SaleEventOut
    offers: list[SellerSaleOffer]


# --- Category pages and admin categories (N10) ------------------------------------------------

CATEGORY_NAME_MAX = 80


def _tidy_name(value: str | None) -> str | None:
    if value is None:
        return None
    return " ".join(value.split()) or None


class CategoryPage(BaseModel):
    category: CategoryResponse = Field(description="With its visible subcategories")
    parent: CategoryRef | None


class AdminCategory(BaseModel):
    id: uuid.UUID
    slug: str
    name_en: str
    name_ne: str | None
    parent_slug: str | None
    sort_order: int
    is_hidden: bool
    product_count: int = Field(description="Products in it, withdrawn ones included")


class CategoryIn(BaseModel):
    name_en: str = Field(min_length=2, max_length=CATEGORY_NAME_MAX)
    name_ne: str | None = Field(default=None, max_length=CATEGORY_NAME_MAX)
    parent_slug: str | None = Field(default=None, description="A top-level category, or none")

    @field_validator("name_en", "name_ne")
    @classmethod
    def _tidy(cls, value: str | None) -> str | None:
        return _tidy_name(value)


class CategoryUpdate(BaseModel):
    name_en: str | None = Field(default=None, min_length=2, max_length=CATEGORY_NAME_MAX)
    name_ne: str | None = Field(default=None, max_length=CATEGORY_NAME_MAX)
    is_hidden: bool | None = None

    @field_validator("name_en", "name_ne")
    @classmethod
    def _tidy(cls, value: str | None) -> str | None:
        return _tidy_name(value)


class CategoryReorder(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=200, description="Siblings, in order")
