"""Complaints to Cartmandu (ADR 0047): a number, a last day for the answer, one answer."""

import enum
import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, Date, DateTime, Enum, ForeignKey, Identity, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ComplaintTopic(enum.StrEnum):
    SHOP = "shop"
    DELIVERY = "delivery"
    PAYMENT = "payment"
    ACCOUNT = "account"
    OTHER = "other"


class Complaint(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "complaints"
    # Admins work through the open ones by their last day.
    __table_args__ = (Index("ix_complaints_answered_at_answer_by", "answered_at", "answer_by"),)

    # Shown to people as "C-001001".
    number: Mapped[int] = mapped_column(BigInteger, Identity(start=1001), unique=True)
    # Null for somebody without an account. They read the answer with the number and the contact.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    contact: Mapped[str] = mapped_column(String(254))
    topic: Mapped[ComplaintTopic] = mapped_column(
        Enum(
            ComplaintTopic,
            name="complaint_topic",
            native_enum=False,
            length=10,
            values_callable=lambda e: [m.value for m in e],
        )
    )
    # As typed: a hint for the admin, not proof that the order is theirs.
    order_number: Mapped[str | None] = mapped_column(String(24))
    message: Mapped[str] = mapped_column(Text)
    # A promise: kept as a date, so a later change of the rule does not move it (Kathmandu).
    answer_by: Mapped[date] = mapped_column(Date)
    answer: Mapped[str | None] = mapped_column(Text)
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    answered_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )

    @property
    def shown_number(self) -> str:
        return f"C-{self.number:06d}"
