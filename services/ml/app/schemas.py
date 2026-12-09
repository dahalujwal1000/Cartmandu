from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.recommender import ReasonCode
from app.review_fraud import FlagCode


class HealthResponse(BaseModel):
    status: Literal["ok"]
    version: str


class ModelInfo(BaseModel):
    name: str
    version: str
    trained_at: str
    run_id: str | None = None
    label: str | None = None  # the synthetic-data label, when it applies
    test: dict[str, float] = Field(default_factory=dict)  # the model's test-split metrics
    baseline_test: dict[str, float] = Field(default_factory=dict)  # its baseline's, same split


class ModelsResponse(BaseModel):
    models: list[ModelInfo]


class Reason(BaseModel):
    code: str
    text: str


class CodRiskResponse(BaseModel):
    level: Literal["low", "medium", "high"]
    score: float
    reasons: list[Reason]
    model_version: str


class Touch(BaseModel):
    slug: str = Field(min_length=1, max_length=200)
    kind: Literal["view", "cart", "purchase"]


class RecommendRequest(BaseModel):
    """A shopper's recent products, from the API (the service never sees who the shopper is)."""

    touches: list[Touch] = Field(max_length=100)
    exclude: list[str] = Field(default_factory=list, max_length=100)
    k: int = Field(default=10, ge=1, le=50)


class RecommendedItem(BaseModel):
    slug: str
    score: float
    reason: ReasonCode
    because: str  # the slug of the product behind the reason; the UI words it in each language


class RecommendResponse(BaseModel):
    items: list[RecommendedItem]
    model_version: str


class ReviewFlag(BaseModel):
    code: FlagCode
    text: str


class ReviewFraudResponse(BaseModel):
    score: float
    flagged: bool  # hold the review for an admin
    flags: list[ReviewFlag]  # why, when flagged; empty otherwise
    model_version: str


class ForecastDay(BaseModel):
    date: date
    units: float


class RestockOut(BaseModel):
    needed: bool
    quantity: int = Field(description="Units to order now (0 when no restock is needed)")
    reorder_point: float = Field(description="Expected sales over the lead time plus safety stock")
    days_of_cover: float | None = Field(description="Days the stock lasts at the forecast rate")


class ForecastResponse(BaseModel):
    forecast: list[ForecastDay]
    expected_units: float = Field(description="Sum of the forecast over the horizon")
    restock: RestockOut
    model_version: str
