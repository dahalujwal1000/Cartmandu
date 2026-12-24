"""Seller panel bodies (Phase 3): orders and shipping (slice 2); listings, CSV import,
dashboard and payouts (slice 4, ADR 0010). Money is integer paisa."""

import uuid
from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from app.modules.catalog.listing_check import ToAdd
from app.modules.catalog.schemas import ImageResponse, ProductSummary
from app.modules.catalog.service import (
    MAX_DELIVERY_DAYS,
    MAX_DELIVERY_FEE_PAISA,
    MAX_PRICE_PAISA,
    MAX_STOCK,
)
from app.modules.catalog.sizes import MAX_SIZE_LENGTH, MAX_SIZES
from app.modules.checkout.schemas import AddressSnapshot
from app.modules.delivery.schemas import DoorProblemResponse
from app.modules.orders.schemas import IssueResponse, OrderItemResponse, ProofIds, ReturnOutcome
from app.modules.shops.schemas import ShopRecord


class SellerOrder(BaseModel):
    id: uuid.UUID
    number: str
    placed_at: datetime
    status: str
    payment_method: str
    total_paisa: int = Field(
        description="Items plus delivery: what the seller is paid on. A coupon is Cartmandu's cost"
    )
    deliver_to_district: str
    items: list[OrderItemResponse]
    can_ship: bool
    ship_by: date | None = Field(
        description="Last day to send it (Kathmandu); after it the order is cancelled and "
        "refunded. Null when there is nothing to send, and for orders from before this rule"
    )
    can_cancel: bool = Field(description="The parcel is with me and I may say I cannot send it")
    delivery_attempts: int
    door_problem: DoorProblemResponse | None = Field(
        default=None, description="Why the buyer gave the last parcel back at the door (ADR 0044)"
    )


class CancelReason(StrEnum):
    OUT_OF_STOCK = "out_of_stock"
    DAMAGED = "damaged"
    CANNOT_DELIVER = "cannot_deliver"
    OTHER = "other"


MIN_CANCEL_NOTE = 10


class SellerCancel(BaseModel):
    """Why a seller cannot send an order. The buyer reads it."""

    reason: CancelReason
    note: str = Field(default="", max_length=300, description="Required when the reason is other")
    sold_out: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=50,
        description="With out_of_stock: the ids of the order's items that are gone. Their stock "
        "becomes 0; the other items go back on sale",
    )

    @model_validator(mode="after")
    def _fits_the_reason(self) -> Self:
        self.note = self.note.strip()
        if self.reason is CancelReason.OTHER and len(self.note) < MIN_CANCEL_NOTE:
            raise ValueError("Tell the buyer in a few words why you cannot send it.")
        if (self.reason is CancelReason.OUT_OF_STOCK) != bool(self.sold_out):
            raise ValueError("Name what is sold out, and only when that is the reason.")
        return self


class SellerOrderList(BaseModel):
    items: list[SellerOrder]
    total: int
    next_offset: int | None


class SellerReturn(SellerOrder):
    requested_at: datetime
    issue: IssueResponse | None


class SellerReturnPage(BaseModel):
    items: list[SellerReturn]
    total: int
    next_offset: int | None


class ReturnDecision(BaseModel):
    """`accept` promises to take the item back, and the note says how it gets there. `refund`
    means that it is back and pays the buyer."""

    decision: Literal["accept"] | ReturnOutcome
    note: str | None = Field(
        default=None,
        max_length=300,
        description="Required to accept, reject or escalate: the buyer sees it",
    )

    @model_validator(mode="after")
    def _accepting_says_how(self) -> Self:
        self.note = (self.note or "").strip() or None
        if self.decision == "accept" and self.note is None:
            raise ValueError("Say how the item comes back to you.")
        return self


MIN_ANSWER = 10


class DisputeAnswer(BaseModel):
    """The shop's side of a dispute, told once. Cartmandu and the buyer read it."""

    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=MIN_ANSWER, max_length=1000)
    ]
    photo_ids: ProofIds = Field(default_factory=list)


# --- Listings --------------------------------------------------------------------------------


class SellerListing(BaseModel):
    offer_id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    brand: str | None
    sku: str
    variant_attributes: dict[str, str] = Field(description="The size, if it comes in sizes")
    category_slug: str
    image: ImageResponse | None
    mrp_paisa: int | None
    price_paisa: int
    delivery_fee_paisa: int
    stock: int
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int
    is_active: bool = Field(description="False: hidden from buyers")
    low_stock: bool = Field(description="Active with 5 or fewer left")
    updated_at: datetime
    photos: list[ImageResponse] = Field(default_factory=list)
    can_edit_photos: bool = Field(
        default=False, description="This seller added the product, so they may change its photos"
    )
    can_add_sizes: bool = Field(
        default=False, description="This seller added the product, so they may give it sizes"
    )
    to_add: list[ToAdd] = Field(
        default_factory=list,
        description="What would help buyers find and trust a product that this seller added",
    )


class ListingCounts(BaseModel):
    all: int
    low_stock: int
    hidden: int
    to_improve: int = Field(description="Products this seller added that lack something")


class SimilarProduct(ProductSummary):
    """A product with nearly the same name."""

    yours: bool = Field(description="This seller has a listing for it, perhaps a hidden one")


class ListingPage(BaseModel):
    items: list[SellerListing]
    total: int = Field(description="Listings matching the search and view")
    counts: ListingCounts = Field(description="All of the seller's listings, by view")
    next_offset: int | None


def _trimmed(value: str | None) -> str | None:
    if value is None:
        return None
    return " ".join(value.split()) or None


def _stripped(value: str | None) -> str | None:
    return (value or "").strip() or None


MAX_PRODUCT_PHOTOS = 8
MIN_NAME = 2  # characters
MAX_BASE_SKU = 40  # leaves room for the size behind it


class PhotosRequest(BaseModel):
    photo_ids: list[uuid.UUID] = Field(
        max_length=MAX_PRODUCT_PHOTOS, description="In display order; the first is the main photo"
    )


class NewSize(BaseModel):
    size: str = Field(
        min_length=1,
        max_length=MAX_SIZE_LENGTH,
        description='As buyers know it: "EU 41" (for a shoe "41" will do), "M", "32", "6-7 years"',
    )
    stock: int = Field(ge=0, le=MAX_STOCK)

    @field_validator("size")
    @classmethod
    def _one_line(cls, value: str) -> str:
        size = _trimmed(value)
        if size is None:
            raise ValueError("a size needs a name")
        return size


class SizesRequest(BaseModel):
    sizes: list[NewSize] = Field(min_length=1, max_length=MAX_SIZES)


class OfferTerms(BaseModel):
    """The seller's offer for a product: its price, how many there are and how it is delivered."""

    price_paisa: int = Field(ge=1, le=MAX_PRICE_PAISA)
    stock: int | None = Field(default=None, ge=0, le=MAX_STOCK, description="Unless it has sizes")
    sizes: list[NewSize] = Field(default_factory=list, max_length=MAX_SIZES)
    delivery_fee_paisa: int = Field(default=0, ge=0, le=MAX_DELIVERY_FEE_PAISA)
    cod_available: bool = True
    delivery_days_min: int = Field(default=2, ge=0, le=MAX_DELIVERY_DAYS)
    delivery_days_max: int = Field(default=4, ge=0, le=MAX_DELIVERY_DAYS)

    @model_validator(mode="after")
    def _complete(self) -> Self:
        if self.delivery_days_min > self.delivery_days_max:
            raise ValueError("delivery_days_min cannot be more than delivery_days_max")
        if (self.stock is None) == (not self.sizes):
            raise ValueError("send a stock, or sizes with a stock each")
        return self


class NewListingRequest(OfferTerms):
    """A product the catalogue does not have yet, and the seller's offer for it."""

    name_en: str = Field(min_length=MIN_NAME, max_length=200)
    name_ne: str | None = Field(default=None, max_length=200)
    brand: str | None = Field(default=None, max_length=80)
    description: str | None = Field(default=None, max_length=4000)
    category: str = Field(min_length=1, max_length=80, description="Category slug")
    sku: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{1,59}$",
        description="Leave out to have one made. With sizes each one ends with its size: BOOT-EU41",
    )
    mrp_paisa: int | None = Field(default=None, ge=1, le=MAX_PRICE_PAISA)
    photo_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=MAX_PRODUCT_PHOTOS,
        description="Uploaded with POST /media?purpose=product; the first is the main photo",
    )

    _one_line = field_validator("name_en", "name_ne", "brand")(_trimmed)
    _strip = field_validator("description")(_stripped)

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if self.name_en is None or len(self.name_en) < MIN_NAME:
            raise ValueError(f"name_en needs at least {MIN_NAME} characters")
        if self.mrp_paisa is not None and self.price_paisa > self.mrp_paisa:
            raise ValueError("price_paisa cannot be more than mrp_paisa")
        if self.sizes and self.sku is not None and len(self.sku) > MAX_BASE_SKU:
            raise ValueError(f"with sizes, sku can be at most {MAX_BASE_SKU} characters")
        return self


class ProductDetails(BaseModel):
    """Only the fields sent change; null empties one. The English name can't be empty."""

    name_en: str | None = Field(default=None, max_length=200)
    name_ne: str | None = Field(default=None, max_length=200)
    brand: str | None = Field(default=None, max_length=80)
    description: str | None = Field(default=None, max_length=4000)
    mrp_paisa: int | None = Field(default=None, ge=1, le=MAX_PRICE_PAISA)

    _one_line = field_validator("name_en", "name_ne", "brand")(_trimmed)
    _strip = field_validator("description")(_stripped)

    @model_validator(mode="after")
    def _something(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("send at least one field")
        if "name_en" in self.model_fields_set and len(self.name_en or "") < MIN_NAME:
            raise ValueError(f"name_en needs at least {MIN_NAME} characters")
        return self


class OfferUpdate(BaseModel):
    """Only the fields sent change."""

    price_paisa: int | None = Field(default=None, ge=1, le=MAX_PRICE_PAISA)
    delivery_fee_paisa: int | None = Field(default=None, ge=0, le=MAX_DELIVERY_FEE_PAISA)
    stock: int | None = Field(default=None, ge=0, le=MAX_STOCK)
    cod_available: bool | None = None
    is_active: bool | None = None
    delivery_days_min: int | None = Field(default=None, ge=0, le=MAX_DELIVERY_DAYS)
    delivery_days_max: int | None = Field(default=None, ge=0, le=MAX_DELIVERY_DAYS)

    @model_validator(mode="after")
    def _something(self) -> Self:
        if all(v is None for v in self.model_dump(exclude={"offer_id"}).values()):
            raise ValueError("send at least one field to change")
        return self


class OfferChange(OfferUpdate):
    offer_id: uuid.UUID


class OffersUpdate(BaseModel):
    """Several listings at once, such as every size of a product: all are saved, or none."""

    offers: list[OfferChange] = Field(min_length=1, max_length=MAX_SIZES)

    @field_validator("offers")
    @classmethod
    def _each_once(cls, value: list[OfferChange]) -> list[OfferChange]:
        if len({o.offer_id for o in value}) < len(value):
            raise ValueError("send each offer_id only once")
        return value


# --- CSV import --------------------------------------------------------------------------------


class ImportProblem(BaseModel):
    line: int = Field(description="0: the whole file; 1: the header row")
    column: str | None
    code: str


ImportAction = Literal["create", "size", "add", "update", "unchanged"]


class ImportRow(BaseModel):
    line: int
    sku: str
    action: ImportAction = Field(
        description="create: new product; size: one more size of a product you added, or that an "
        "earlier line creates; add: start selling a catalogue product; update: change your "
        "offer; unchanged: nothing to do"
    )
    size: str | None = Field(default=None, description="The size a create or a size line adds")
    fields: list[str] = Field(description="What an update changes")
    ignored: list[str] = Field(
        default_factory=list,
        description="Product columns that differ from the catalogue but a CSV does not change "
        "for a product that already exists (name, category, brand, description, MRP, size)",
    )


class ImportReport(BaseModel):
    applied: bool = Field(description="True only when the file had no problems and was saved")
    created: int
    sizes: int = Field(description="New sizes, beside the first one of each new product")
    added: int
    updated: int
    unchanged: int
    rows: list[ImportRow]
    problems: list[ImportProblem]


# --- Dashboard and payouts ---------------------------------------------------------------------


class DashboardOrders(BaseModel):
    to_ship: int = Field(description="Paid, or cash on delivery, and waiting for you to ship")
    last_day: int = Field(
        description="To ship, or to send again, today at the latest: tomorrow they are cancelled"
    )
    failed_delivery: int
    on_the_way: int = Field(description="With a rider, or at the buyer's door")
    awaiting_payment: int
    returns_and_disputes: int
    completed: int
    cancelled_or_refunded: int


class SalesPoint(BaseModel):
    day: date = Field(description="Calendar day in Asia/Kathmandu")
    orders: int
    gross_paisa: int


class TopProduct(BaseModel):
    product_slug: str
    name_en: str
    units: int
    gross_paisa: int


class SellerDashboard(BaseModel):
    orders: DashboardOrders
    sales_days: int
    sales: list[SalesPoint] = Field(
        description="Completed sales per day (delivery confirmed with the code), oldest first"
    )
    sales_orders: int
    sales_gross_paisa: int
    top_products: list[TopProduct]
    listings: ListingCounts
    low_stock: list[SellerListing]
    restock_alerts: int = Field(
        default=0, description="Listings the demand forecaster says to restock now"
    )
    returns_waiting: int = Field(default=0, description="Return requests I still have to decide")
    unanswered_questions: int = 0
    record: ShopRecord = Field(description="How my orders of the last 90 days went (ADR 0043)")
    record_from: int = Field(description="Buyers see the record from this many orders")


class PayoutEntry(BaseModel):
    at: datetime
    order_id: uuid.UUID
    order_number: str
    kind: Literal["released", "refunded_after_completion", "other"]
    gross_paisa: int
    commission_paisa: int
    net_paisa: int = Field(description="To you; negative when taken back")
    on_hold: Literal["return_window", "return_open", "dispute_open"] | None = Field(
        description="Why a buyer can still get this back; null when it is yours for good"
    )
    free_on: date | None = Field(description="The day the return window ends")


class PayoutHold(BaseModel):
    day: date | None = Field(
        description="From this day it is ready; null as long as a return or dispute is undecided"
    )
    paisa: int
    orders: int


class SellerPayouts(BaseModel):
    balance_paisa: int = Field(description="Earned and not yet paid out (no transfers in the demo)")
    ready_paisa: int = Field(description="The part of it that no buyer can get back any more")
    on_hold_paisa: int = Field(description="The part of it that a buyer can still get back")
    holds: list[PayoutHold] = Field(description="When it becomes ready, soonest first")
    released_paisa: int
    clawed_back_paisa: int
    commission_paisa: int
    commission_bps: int
    held_paisa: int = Field(description="In escrow for orders not yet delivered")
    entries: list[PayoutEntry]
    total: int
    next_offset: int | None


class PackingSlip(BaseModel):
    """What goes in the parcel and on it (M8)."""

    number: str
    placed_at: datetime
    status: str
    payment_method: str
    shop_name: str
    ships_from_district: str
    items: list[OrderItemResponse]
    address: AddressSnapshot
    cod_to_collect_paisa: int = Field(
        description="Cash the rider collects at the door: the total less any deposit; 0 when "
        "prepaid or already collected"
    )
    is_gift: bool = False
    gift_message: str | None = Field(default=None, description="Plain text, as typed (N4)")
