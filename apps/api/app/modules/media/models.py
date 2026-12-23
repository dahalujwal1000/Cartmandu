"""Uploaded photos (ADR 0023): who sent them, what for, and whether something uses them yet.

The files live outside the database, at `{MEDIA_ROOT}/{id}/{width}.webp`.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, SmallInteger, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, UUIDPrimaryKeyMixin


class MediaPurpose(enum.StrEnum):
    PRODUCT = "product"  # a seller's listing photo
    REVIEW = "review"  # a buyer's review photo
    KYC = "kyc"  # a seller's PAN/VAT certificate (N12): private, admins only
    EVIDENCE = "evidence"  # proof for a return or dispute (ADR 0042): private, links that expire


class MediaStatus(enum.StrEnum):
    PENDING = "pending"  # uploaded, not used yet: deleted after 24 hours
    ATTACHED = "attached"  # shown on a product or review


def _values(e: type[enum.Enum]) -> list[str]:
    return [m.value for m in e]


class MediaFile(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "media_files"
    __table_args__ = (
        Index("ix_media_files_pending", "created_at", postgresql_where=text("status = 'pending'")),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    purpose: Mapped[MediaPurpose] = mapped_column(
        Enum(MediaPurpose, name="media_purpose", values_callable=_values)
    )
    status: Mapped[MediaStatus] = mapped_column(
        Enum(MediaStatus, name="media_status", values_callable=_values),
        default=MediaStatus.PENDING,
        server_default=MediaStatus.PENDING.value,
    )
    width: Mapped[int] = mapped_column(SmallInteger)  # of the largest stored copy
    height: Mapped[int] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # KYC documents only (N12): what is stored (image/webp or application/pdf), and when the
    # sweep deletes it (30 days after the admin's decision).
    content_type: Mapped[str | None] = mapped_column(String(40))
    delete_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
