from typing import Literal

from pydantic import BaseModel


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
