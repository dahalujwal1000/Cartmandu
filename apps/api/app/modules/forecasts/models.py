"""The latest demand forecast per listing (ADR 0020): written by the batch, read by the panel."""

import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class DemandForecast(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "demand_forecasts"
    __table_args__ = (
        CheckConstraint("expected_units >= 0", name="expected_not_negative"),
        CheckConstraint("lead_time_days > 0", name="lead_time_positive"),
    )

    offer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("offers.id", ondelete="CASCADE"), unique=True
    )
    seller_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    # When the batch made it, and the last day of sales it used (Kathmandu calendar).
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    history_end: Mapped[date] = mapped_column(Date)
    daily: Mapped[list[float]] = mapped_column(JSONB)  # units per day, the day after history_end on
    expected_units: Mapped[float] = mapped_column(Float)
    # Restock when stock falls below reorder_point; then order up to order_up_to units. Both are
    # from the forecast and safety stock, so the panel can compare them with today's stock.
    reorder_point: Mapped[float] = mapped_column(Float)
    order_up_to: Mapped[float] = mapped_column(Float)
    lead_time_days: Mapped[int] = mapped_column(Integer)
    model_version: Mapped[str] = mapped_column(String(80))
