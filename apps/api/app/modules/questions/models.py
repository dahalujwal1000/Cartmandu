"""Product questions and answers (M7)."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, UUIDPrimaryKeyMixin


class PostStatus(enum.StrEnum):
    PUBLISHED = "published"
    HIDDEN = "hidden"  # removed by an admin (audited); kept for the record


def _status() -> Enum:
    return Enum(
        PostStatus,
        name="qa_status",
        native_enum=False,
        length=10,
        values_callable=lambda e: [m.value for m in e],
    )


class ProductQuestion(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "product_questions"
    __table_args__ = (Index("ix_product_questions_product_created", "product_id", "created_at"),)

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    asker_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[PostStatus] = mapped_column(_status(), default=PostStatus.PUBLISHED)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    answers: Mapped[list["ProductAnswer"]] = relationship(
        back_populates="question", order_by="ProductAnswer.created_at", lazy="selectin"
    )


class ProductAnswer(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "product_answers"

    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("product_questions.id", ondelete="CASCADE"), index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    author_role: Mapped[str] = mapped_column(String(10))  # "seller" or "admin"
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[PostStatus] = mapped_column(_status(), default=PostStatus.PUBLISHED)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    question: Mapped[ProductQuestion] = relationship(back_populates="answers")
