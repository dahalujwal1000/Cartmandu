from sqlalchemy import Index, String, true
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PickupPoint(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A courier counter where a buyer collects a parcel (Nepal roadmap N13, ADR 0035).

    Synthetic in the demo (decision D4). Points are hidden, never deleted: orders keep a
    snapshot of the point they were sent to.
    """

    __tablename__ = "pickup_points"
    __table_args__ = (Index("ix_pickup_points_district", "district"),)

    name: Mapped[str] = mapped_column(String(80))
    district: Mapped[str] = mapped_column(String(40))  # canonical district name
    address: Mapped[str] = mapped_column(String(200))
    opening_hours: Mapped[str] = mapped_column(String(80))
    phone: Mapped[str] = mapped_column(String(10))
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
