"""What a buyer said when returning an order or reporting a problem after delivery (ADR 0022).

The order's state lives in escrow; this table keeps only the buyer's reason and details.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Text, UniqueConstraint, func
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
