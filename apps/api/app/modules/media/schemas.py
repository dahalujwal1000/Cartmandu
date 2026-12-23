import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class MediaOut(BaseModel):
    id: uuid.UUID
    url: str = Field(description="1200 px wide WebP (or the original width, if smaller)")
    thumb: str = Field(description="640 px wide WebP")
    width: int
    height: int


class PrivatePhoto(BaseModel):
    """Proof for a return or dispute (ADR 0042). The links stop working after one to two hours."""

    url: str = Field(description="1200 px wide WebP (or the original width, if smaller)")
    thumb: str = Field(description="640 px wide WebP")


class KycDocumentOut(BaseModel):
    """A seller's PAN/VAT certificate (N12). Never a URL: only admins can open the file."""

    content_type: str = Field(description="image/webp or application/pdf")
    uploaded_at: datetime
    delete_after: datetime | None = Field(
        default=None, description="Deleted then: 30 days after the verification decision"
    )
