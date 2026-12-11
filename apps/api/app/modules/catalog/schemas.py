"""Request and response models for the catalogue. All money fields are integer paisa."""

import uuid
from datetime import date
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ProductSort(StrEnum):
    RELEVANCE = "relevance"  # best search match first; same as newest without a query
    NEWEST = "newest"
    PRICE_ASC = "price_asc"
    PRICE_DESC = "price_desc"
    NAME = "name"
    RATING = "rating"  # highest average first, then most reviews


class CategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name_en: str
    name_ne: str | None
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
        description="Lowest landed price (price + delivery) across active offers"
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


class BrandCount(BaseModel):
    brand: str
    count: int


class ProductPage(BaseModel):
    items: list[ProductSummary]
    next_cursor: str | None
    brands: list[BrandCount] = Field(
        default_factory=list,
        description="First page only: up to 20 brands in these results (before the brand "
        "filter), most products first",
    )
    match: Literal["all", "any", "none"] = Field(
        default="none",
        description="With a search query: 'all' words matched, or 'any' when no product matched "
        "every word and the results fall back to products matching some of them",
    )


class SuggestProduct(BaseModel):
    slug: str
    name_en: str
    category: CategoryRef
    best_price_paisa: int | None
    image: ImageResponse | None


class SuggestResponse(BaseModel):
    query: str
    categories: list[CategoryRef]
    products: list[SuggestProduct]


class OfferResponse(BaseModel):
    id: uuid.UUID
    seller_id: uuid.UUID
    seller_slug: str = Field(default="", description="The seller's shop page, /shops/{slug}")
    seller_name: str
    seller_verified: bool
    price_paisa: int
    delivery_fee_paisa: int
    landed_price_paisa: int
    stock: int
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int


class VariantResponse(BaseModel):
    id: uuid.UUID
    sku: str
    attributes: dict[str, str]
    offers: list[OfferResponse] = Field(description="Sorted by landed price, cheapest first")


class PricePoint(BaseModel):
    day: date = Field(description="Calendar day in Asia/Kathmandu")
    price_paisa: int = Field(description="Lowest offer price that day")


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
    price_history: list[PricePoint] = Field(description="Last 30 days, one point per day")
    lowest_in_30_days: bool = Field(
        description="Today's lowest offer price is the lowest of the last 30 days"
    )


class DealItem(BaseModel):
    """A real deal (N8): today's price against the offer's own usual price, never the MRP."""

    product: ProductSummary
    offer_id: uuid.UUID
    seller_name: str
    price_paisa: int
    usual_price_paisa: int = Field(description="Median of the daily price over the last 30 days")
    drop_percent: int = Field(description="Whole percent below the usual price, at least 10")


class DealPage(BaseModel):
    items: list[DealItem]
    next_cursor: str | None
