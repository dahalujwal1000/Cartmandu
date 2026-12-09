from typing import Literal

from pydantic import BaseModel, Field

from app.modules.catalog.schemas import ProductSummary

# Why a product is shown. The first two come from the model (services/ml/app/recommender.py);
# the rest from the popularity fallback (AGENTS.md 9.5). The web app words each in both languages.
RecommendationReason = Literal[
    "chosen_together", "similar", "more_in_category", "popular", "new_arrival"
]


class BecauseProduct(BaseModel):
    slug: str
    name_en: str
    name_ne: str | None


class Recommendation(BaseModel):
    product: ProductSummary
    reason: RecommendationReason
    because: BecauseProduct | None = Field(
        default=None, description="The product behind an chosen_together or similar reason"
    )


class RecommendationList(BaseModel):
    items: list[Recommendation]
    fallback: bool = Field(
        description="True when the recommender could not answer in time and the list is the "
        "popularity fallback"
    )
    model_version: str | None = Field(description="Set when the recommender answered")
