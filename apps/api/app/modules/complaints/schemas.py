import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.modules.complaints.models import ComplaintTopic

LongText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True)]


class ComplaintIn(BaseModel):
    topic: ComplaintTopic
    message: LongText
    order_number: Annotated[ShortText, Field(max_length=24)] | None = None
    contact: Annotated[ShortText, Field(max_length=254)] | None = Field(
        default=None, description="Mobile number or email. Needed without an account"
    )


class ComplaintOut(BaseModel):
    number: str = Field(description="Shown to people, e.g. C-001001")
    topic: ComplaintTopic
    order_number: str | None
    message: str
    created_at: datetime
    answer_by: date = Field(description="Last day for the answer (Kathmandu)")
    answer: str | None
    answered_at: datetime | None


class ComplaintLookup(BaseModel):
    number: str = Field(max_length=40)
    contact: str = Field(max_length=254, description="The mobile number or email given with it")


class AdminComplaint(ComplaintOut):
    id: uuid.UUID
    name: str | None = Field(description="Null for somebody without an account")
    contact: str
    late: bool = Field(description="The last day is over and there is no answer")


class AdminComplaintPage(BaseModel):
    items: list[AdminComplaint]
    total: int
    next_offset: int | None


class ComplaintAnswer(BaseModel):
    answer: LongText
