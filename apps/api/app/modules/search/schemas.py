import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SearchMissOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    query: str
    count: int
    last_seen: datetime


class SynonymIn(BaseModel):
    term: str = Field(min_length=2, max_length=80)
    expands_to: list[str] = Field(min_length=1, max_length=10)


class SynonymOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    term: str
    expands_to: list[str]
    created_at: datetime
