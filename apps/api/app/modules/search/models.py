"""Search misses and admin synonyms (Nepal roadmap N3).

A miss is a normalised query that found nothing, so admins can see which spellings to add.
Queries with 7 or more digits are never stored: they may be phone numbers.
"""

import uuid
from datetime import datetime

from sqlalchemy import ARRAY, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, UUIDPrimaryKeyMixin


class SearchMiss(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "search_misses"

    query: Mapped[str] = mapped_column(String(80), unique=True)
    count: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SearchSynonym(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "search_synonyms"

    term: Mapped[str] = mapped_column(String(80), unique=True)
    expands_to: Mapped[list[str]] = mapped_column(ARRAY(String(80)))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
