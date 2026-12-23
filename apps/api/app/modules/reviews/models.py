"""Verified-purchase product reviews and helpful votes (R18, ADR 0014)."""

import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.catalog.fit import Fit


class ReviewStatus(enum.StrEnum):
    PUBLISHED = "published"
    # The fake-review detector flagged it: not listed until an admin decides (ADR 0019).
    HELD = "held"
    # Removed by an admin; not listed.
    HIDDEN = "hidden"


class Review(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "reviews"
    __table_args__ = (
        UniqueConstraint("product_id", "buyer_id"),  # one review per buyer per product
        CheckConstraint("rating BETWEEN 1 AND 5", name="rating_range"),
        CheckConstraint("helpful_count >= 0", name="helpful_not_negative"),
        CheckConstraint(
            "fraud_score IS NULL OR (fraud_score >= 0 AND fraud_score <= 1)",
            name="fraud_score_range",
        ),
        Index(
            "ix_reviews_unchecked", "created_at", postgresql_where=text("fraud_checked_at IS NULL")
        ),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="RESTRICT"), index=True
    )
    buyer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    rating: Mapped[int] = mapped_column(SmallInteger)
    title: Mapped[str | None] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[ReviewStatus] = mapped_column(
        Enum(ReviewStatus, name="review_status", values_callable=lambda e: [m.value for m in e]),
        default=ReviewStatus.PUBLISHED,
        server_default=ReviewStatus.PUBLISHED.value,
    )
    helpful_count: Mapped[int] = mapped_column(default=0, server_default="0")
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The seller and delivery time of the completed order that made this a verified purchase.
    seller_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # What the fake-review detector said; null until checked (AGENTS.md 9.5: checked after
    # publishing, never blocking).
    fraud_score: Mapped[float | None] = mapped_column(Float)
    fraud_flags: Mapped[list[str] | None] = mapped_column(JSONB(none_as_null=True))
    fraud_model: Mapped[str | None] = mapped_column(String(80))
    fraud_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    fraud_attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Up to 3 photos the buyer uploaded (ADR 0023); shown and held together with the review.
    photos: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default="[]")
    # The seller's one public answer (M5), editable; only the review's seller_id may write it.
    # The size this buyer received, and how it fits; both empty for a product without sizes.
    size: Mapped[str | None] = mapped_column(String(60))
    fit: Mapped[Fit | None] = mapped_column(
        Enum(Fit, name="review_fit", values_callable=lambda e: [m.value for m in e])
    )
    seller_reply: Mapped[str | None] = mapped_column(Text)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReviewVote(UUIDPrimaryKeyMixin, Base):
    """One "helpful" per user per review."""

    __tablename__ = "review_votes"
    __table_args__ = (UniqueConstraint("review_id", "user_id"),)

    review_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("reviews.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
