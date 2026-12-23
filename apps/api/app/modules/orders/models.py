"""What was said about an order after delivery (ADR 0022, 0042): the buyer's reason and proof, and
what the shop answered.

The order's state lives in escrow; nothing in this table changes it.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, UUIDPrimaryKeyMixin


class IssueKind(enum.StrEnum):
    RETURN = "return"  # T19: the seller decides once the item is back
    PROBLEM = "problem"  # T20: goes straight to an admin dispute


class IssueReason(enum.StrEnum):
    DAMAGED = "damaged"
    WRONG_ITEM = "wrong_item"
    NOT_AS_DESCRIBED = "not_as_described"
    MISSING_ITEMS = "missing_items"
    OTHER = "other"


def _values(e: type[enum.Enum]) -> list[str]:
    return [m.value for m in e]


class OrderIssue(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "order_issues"
    __table_args__ = (UniqueConstraint("order_id", "kind"),)  # one of each per order

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[IssueKind] = mapped_column(
        Enum(IssueKind, name="order_issue_kind", values_callable=_values)
    )
    reason: Mapped[IssueReason] = mapped_column(
        Enum(IssueReason, name="order_issue_reason", values_callable=_values)
    )
    details: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Ids of private photos (media/evidence.py). Links are made on every read, because they expire.
    photos: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    # A return the shop takes back, and how the item gets there. The money moves once it is back.
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accept_note: Mapped[str] = mapped_column(Text, default="", server_default="")
    # The shop's side of a dispute, told once.
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    answer: Mapped[str] = mapped_column(Text, default="", server_default="")
    answer_photos: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
