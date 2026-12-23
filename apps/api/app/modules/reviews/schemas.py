from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from app.modules.catalog.fit import Fit
from app.modules.catalog.schemas import ImageResponse

Title = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]
Rating = Annotated[int, Field(ge=1, le=5)]


class ReviewSort(StrEnum):
    RECENT = "recent"
    HELPFUL = "helpful"


MAX_REVIEW_PHOTOS = 3
PhotoIds = Annotated[
    list[UUID],
    Field(max_length=MAX_REVIEW_PHOTOS, description="Uploaded with POST /media?purpose=review"),
]


class ReviewIn(BaseModel):
    rating: Rating
    title: Title | None = None
    body: Body
    photo_ids: PhotoIds = Field(default_factory=list)
    fit: Fit | None = Field(default=None, description="Only for a product with sizes")


class ReviewChanges(BaseModel):
    rating: Rating | None = None
    title: Title | None = None
    body: Body | None = None
    photo_ids: PhotoIds | None = Field(default=None, description="Replaces the photos when sent")
    fit: Fit | None = Field(default=None, description="Sent as null: takes the answer back")


class ReviewOut(BaseModel):
    id: UUID
    rating: int
    title: str | None
    body: str
    author_name: str = Field(description='First name and initial, e.g. "Maya G."')
    verified_purchase: bool = True
    helpful_count: int
    photos: list[ImageResponse] = Field(default_factory=list)
    created_at: datetime
    edited_at: datetime | None
    status: Literal["published", "held", "hidden"] = Field(
        default="published",
        description="Lists show published reviews only; the author also sees held (being "
        "checked by an admin) and hidden (removed by an admin)",
    )
    seller_reply: "SellerReplyOut | None" = None
    size: str | None = Field(default=None, description="The size this buyer received")
    fit: Fit | None = Field(default=None, description="How that size fits, if they said")


class SellerReplyOut(BaseModel):
    body: str
    replied_at: datetime
    shop_name: str


class ReplyIn(BaseModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=1000)]


class SellerReviewOut(ReviewOut):
    product_slug: str
    product_name: str


class SellerReviewPage(BaseModel):
    items: list[SellerReviewOut]
    total: int
    next_offset: int | None


class RatingSummary(BaseModel):
    count: int
    average: float | None = Field(description="Mean rating to one decimal; null with no reviews")
    stars: list[int] = Field(description="Number of 1, 2, 3, 4 and 5 star reviews, in that order")


class ReviewPage(BaseModel):
    summary: RatingSummary
    items: list[ReviewOut]
    total: int = Field(description="Reviews matching the star filter")
    next_offset: int | None


class MyReviewState(BaseModel):
    can_review: bool = Field(description="Received this product in a completed order")
    review: ReviewOut | None
    size: str | None = Field(
        default=None, description="The size they received; null when it has no sizes to ask about"
    )
    helpful_review_ids: list[UUID]


class HelpfulOut(BaseModel):
    helpful_count: int
    voted: bool
