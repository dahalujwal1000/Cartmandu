import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, UniqueConstraint, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ChatThread(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One conversation between a buyer and a seller, about a product, an order or the shop
    (Nepal roadmap N14, ADR 0036). Starting again with the same subject reuses the thread."""

    __tablename__ = "chat_threads"
    __table_args__ = (
        UniqueConstraint(
            "buyer_id",
            "seller_id",
            "product_id",
            "order_id",
            name="uq_chat_threads_subject",
            postgresql_nulls_not_distinct=True,
        ),
        Index("ix_chat_threads_seller_id", "seller_id"),
    )

    buyer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL")
    )
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ChatMessage(UUIDPrimaryKeyMixin, Base):
    """A text message, stored already masked (no phone numbers, emails or links).

    `report_status` is set when the other party reports it: "open" until an admin keeps or
    removes it. A removed message keeps its row (and text, for the audit) but is not shown.
    """

    __tablename__ = "chat_messages"
    __table_args__ = (
        Index("ix_chat_messages_thread_id_created_at", "thread_id", "created_at"),
        Index("ix_chat_messages_report_status", "report_status"),
    )

    thread_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("chat_threads.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    sender_role: Mapped[str] = mapped_column(String(10))  # "buyer" or "seller"
    body: Mapped[str] = mapped_column(String(1000))
    masked: Mapped[bool] = mapped_column(default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp(), nullable=False
    )
    report_status: Mapped[str | None] = mapped_column(String(10))  # open, kept, removed
    report_reason: Mapped[str | None] = mapped_column(String(300))
    reported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
