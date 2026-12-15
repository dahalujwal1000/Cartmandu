"""Chat request and response bodies (Nepal roadmap N14)."""

import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, Field, field_validator, model_validator

MESSAGE_MAX = 1000


class StartThread(BaseModel):
    """A buyer starts (or reopens) a thread: about an order of theirs, or with a seller,
    optionally about one product."""

    order_id: uuid.UUID | None = None
    seller_id: uuid.UUID | None = None
    product_slug: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _subject(self) -> Self:
        if (self.order_id is None) == (self.seller_id is None):
            raise ValueError("give either order_id or seller_id")
        if self.order_id is not None and self.product_slug is not None:
            raise ValueError("an order thread is about the order, not a product")
        return self


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=MESSAGE_MAX)

    @field_validator("body")
    @classmethod
    def _clean(cls, value: str) -> str:
        clean = "".join(ch for ch in value if ch == "\n" or ch.isprintable()).strip()
        if not clean:
            raise ValueError("write a message")
        return clean


class ReportIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class ThreadOut(BaseModel):
    id: uuid.UUID
    role: Literal["buyer", "seller"] = Field(description="The caller's side of the thread")
    other_name: str = Field(description="The shop's name for a buyer; 'Maya G.' for a seller")
    seller_id: uuid.UUID
    shop_slug: str | None
    product_slug: str | None
    product_name: str | None
    order_id: uuid.UUID | None
    order_number: str | None
    last_message: str | None
    last_message_at: datetime | None
    unread: int


class ThreadList(BaseModel):
    items: list[ThreadOut]
    unread_total: int


class MessageOut(BaseModel):
    id: uuid.UUID
    mine: bool
    sender_role: Literal["buyer", "seller"]
    body: str = Field(description="Empty when an admin removed the message")
    masked: bool = Field(description="Contact details or links were hidden")
    removed: bool
    reported: bool = Field(description="Reported by the caller, waiting for an admin")
    created_at: datetime


class ThreadDetail(BaseModel):
    thread: ThreadOut
    messages: list[MessageOut] = Field(description="Oldest first, the latest 200")
    poll_seconds: int = Field(description="How often an open thread asks for new messages")


class ChatReportOut(BaseModel):
    message_id: uuid.UUID
    thread_id: uuid.UUID
    sender_role: Literal["buyer", "seller"]
    sender_name: str
    buyer_name: str
    shop_name: str
    body: str
    reason: str
    reported_at: datetime
    context: list[MessageOut] = Field(description="Up to 5 messages before it, for context")


class ChatDecision(BaseModel):
    decision: Literal["keep", "remove"]
    reason: str | None = Field(default=None, max_length=300)
