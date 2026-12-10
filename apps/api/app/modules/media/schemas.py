import uuid

from pydantic import BaseModel, Field


class MediaOut(BaseModel):
    id: uuid.UUID
    url: str = Field(description="1200 px wide WebP (or the original width, if smaller)")
    thumb: str = Field(description="640 px wide WebP")
    width: int
    height: int
