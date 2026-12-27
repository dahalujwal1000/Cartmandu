import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

Audience = Literal["buyer", "seller"]


class NotificationOut(BaseModel):
    id: uuid.UUID
    kind: str = Field(description='Message key, e.g. "buyer.order_shipped"; the app words it')
    audience: Audience
    order_id: uuid.UUID | None
    order_number: str | None
    product_slug: str | None = Field(default=None, description="Wishlist alerts (M6)")
    product_name: str | None = None
    price_paisa: int | None = None
    ship_by: date | None = Field(default=None, description="ship_reminder: the last day to send it")
    created_at: datetime
    read: bool


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    total: int
    unread: int
    next_offset: int | None


class PhoneRegistration(BaseModel):
    installation_id: str = Field(
        min_length=1,
        max_length=255,
        pattern=r"^[A-Za-z0-9_:\-]+$",
        description="What Firebase calls the app on this phone",
    )


class UnreadCount(BaseModel):
    unread: int
