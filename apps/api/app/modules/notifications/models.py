"""Notifications (ERD `notifications`, ADR 0016): one row per message to one person."""

import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, UUIDPrimaryKeyMixin


class Channel(enum.StrEnum):
    """Where the stub "sends" it besides the in-app list. Both only write to the API log."""

    EMAIL_STUB = "email_stub"
    SMS_STUB = "sms_stub"


class Notification(UUIDPrimaryKeyMixin, Base):
    """Shown in the recipient's list in the app and sent once through a stub channel.

    `kind` names the message ("buyer.order_shipped"); the web renders it in English or Nepali
    from `payload`, which holds the order number and never contact details or codes.
    """

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_id_created_at", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(40))
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    channel: Mapped[Channel] = mapped_column(
        Enum(Channel, name="notification_channel", values_callable=lambda e: [m.value for m in e])
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp(), nullable=False
    )
