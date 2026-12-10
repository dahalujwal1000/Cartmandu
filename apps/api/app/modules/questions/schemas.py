import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints


class QuestionIn(BaseModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)]


class AnswerIn(BaseModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=1000)]


class AnswerOut(BaseModel):
    id: uuid.UUID
    body: str
    author_role: Literal["seller", "admin"]
    author_name: str = Field(description="The shop's name, or Cartmandu for an admin")
    created_at: datetime


class QuestionOut(BaseModel):
    id: uuid.UUID
    body: str
    asker_name: str = Field(description='First name and initial, e.g. "Maya G."')
    created_at: datetime
    answers: list[AnswerOut]


class QuestionPage(BaseModel):
    items: list[QuestionOut]
    total: int
    next_offset: int | None


class SellerQuestionOut(QuestionOut):
    product_slug: str
    product_name: str
    answered_by_me: bool


class SellerQuestionPage(BaseModel):
    items: list[SellerQuestionOut]
    total: int
    next_offset: int | None


class HideIn(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
