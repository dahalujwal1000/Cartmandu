import enum
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    false,
    true,
)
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


class CouponKind(enum.StrEnum):
    PERCENT = "percent"
    FIXED = "fixed"


class Coupon(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A discount code created by an admin and paid for by Cartmandu (ADR 0015).

    Uses are counted from the checkouts that carry the coupon, so a checkout whose payment
    failed or timed out (every order cancelled) gives the use back without bookkeeping.
    """

    __tablename__ = "coupons"
    __table_args__ = (
        CheckConstraint(
            "(kind = 'percent' AND value BETWEEN 1 AND 100) OR (kind = 'fixed' AND value > 0)",
            name="value_range",
        ),
        CheckConstraint(
            "max_discount_paisa IS NULL OR (kind = 'percent' AND max_discount_paisa > 0)",
            name="cap_for_percent",
        ),
        CheckConstraint("min_order_paisa >= 0", name="min_order_not_negative"),
        CheckConstraint("max_uses IS NULL OR max_uses > 0", name="max_uses_positive"),
        CheckConstraint("valid_to IS NULL OR valid_to > valid_from", name="valid_window"),
    )

    code: Mapped[str] = mapped_column(String(20), unique=True)  # upper case, as typed
    kind: Mapped[CouponKind] = mapped_column(
        Enum(CouponKind, name="coupon_kind", values_callable=lambda e: [m.value for m in e])
    )
    value: Mapped[int] = mapped_column(BigInteger)  # whole percent, or paisa for fixed
    max_discount_paisa: Mapped[int | None] = mapped_column(BigInteger)
    min_order_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    valid_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valid_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    max_uses: Mapped[int | None] = mapped_column(Integer)
    once_per_shopper: Mapped[bool] = mapped_column(default=True, server_default=true())
    first_order_only: Mapped[bool] = mapped_column(default=False, server_default=false())
    active: Mapped[bool] = mapped_column(default=True, server_default=true())
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
