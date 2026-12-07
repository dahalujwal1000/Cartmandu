import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import CheckConstraint, ForeignKey, Integer, Numeric, String, false
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Address(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A buyer's saved delivery address in the Nepali landmark format (AGENTS.md 8.5)."""

    __tablename__ = "addresses"
    __table_args__ = (
        CheckConstraint("ward IS NULL OR (ward BETWEEN 1 AND 35)", name="ward_range"),
        CheckConstraint("(lat IS NULL) = (lng IS NULL)", name="pin_complete"),
    )

    # Nullable per the ERD: Phase 3 guest checkouts snapshot an address without an account.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    recipient_name: Mapped[str] = mapped_column(String(80))
    phone: Mapped[str] = mapped_column(String(10))  # normalised 10-digit mobile number
    province: Mapped[str] = mapped_column(String(20))
    district: Mapped[str] = mapped_column(String(40))
    municipality: Mapped[str] = mapped_column(String(80))
    ward: Mapped[int | None] = mapped_column(Integer)
    tole: Mapped[str | None] = mapped_column(String(80))
    landmark: Mapped[str | None] = mapped_column(String(120))
    lat: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    lng: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    quality_flags: Mapped[list[Any]] = mapped_column(JSONB, default=list, server_default="[]")
    is_default: Mapped[bool] = mapped_column(default=False, server_default=false())
