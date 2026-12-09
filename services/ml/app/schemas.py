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
