"""Daily counters for seller analytics (Nepal roadmap N16, ADR 0037).

Counts only: no visitor, cookie or user is stored, so the numbers cannot be traced to a person.
"""

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class ProductViewDay(Base):
    """How many times a product page was opened on a day (Kathmandu date)."""

    __tablename__ = "product_view_days"

    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    views: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class CartAddDay(Base):
    """How many times a seller's offer of a product was added to a cart on a day."""

    __tablename__ = "cart_add_days"

    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), primary_key=True
    )
    seller_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    adds: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
