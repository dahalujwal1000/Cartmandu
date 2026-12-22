"""The shop's festival look (ADR 0038)."""

import uuid

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin

# The one row's id. Fixed, so a second choice can only replace the first.
LOOK_ID = uuid.UUID(int=1)


class FestivalLook(TimestampMixin, Base):
    """What the shop wears: "calendar", or a sale theme for as long as the admin leaves it
    ("classic" is Cartmandu's own look). At most one row; without it the calendar decides."""

    __tablename__ = "festival_look"
    __table_args__ = (CheckConstraint(f"id = '{LOOK_ID}'", name="one_row"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    look: Mapped[str] = mapped_column(String(24))
    chosen_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
