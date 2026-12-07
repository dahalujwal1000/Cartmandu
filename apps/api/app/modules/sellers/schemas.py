"""Seller panel bodies (Phase 3). Slice 2 adds the order list and shipping only."""

import uuid
from datetime import datetime

from pydantic import BaseModel

from app.modules.orders.schemas import OrderItemResponse


class SellerOrder(BaseModel):
    id: uuid.UUID
    number: str
    placed_at: datetime
    status: str
    payment_method: str
    total_paisa: int
    deliver_to_district: str
    items: list[OrderItemResponse]
    can_ship: bool
    delivery_attempts: int


class SellerOrderList(BaseModel):
    items: list[SellerOrder]
