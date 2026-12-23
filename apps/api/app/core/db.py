"""Database engine, session factory and shared declarative base."""

import asyncio
import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import datetime
from functools import lru_cache
from typing import Annotated, Any

from fastapi import Depends
from sqlalchemy import DateTime, MetaData, Select, Uuid, create_engine, func, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import get_settings

# Stable constraint names so Alembic autogenerate produces reversible migrations.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# Connections one process may have open: a few kept ready, the rest only while it is busy.
POOL_SIZE = 5
POOL_OVERFLOW = 10


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class UUIDPrimaryKeyMixin:
    """Primary key convention chosen in ADR 0001: UUID for every table."""

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


class TimestampMixin:
    """`created_at` and `updated_at` on every table, stored as timezone-aware UTC."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


@lru_cache
def get_engine() -> Engine:
    # hide_parameters: a failed query's values (names, phones, addresses) stay out of error logs.
    return create_engine(
        get_settings().database_url,
        pool_size=POOL_SIZE,
        max_overflow=POOL_OVERFLOW,
        pool_pre_ping=True,
        hide_parameters=True,
    )


@lru_cache
def get_sessionmaker() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


@lru_cache
def _turns() -> asyncio.Semaphore:
    return asyncio.Semaphore(POOL_SIZE + POOL_OVERFLOW)


async def request_turn() -> AsyncIterator[None]:
    """Let in only as many requests as there are connections; the others wait without a thread.

    A request keeps its connection until it is answered, and needs a free thread for each step on
    the way. Without turns, a rush of requests fills every thread with waits for a connection,
    those that have one find no thread to finish in, and the API stands still until the waits
    time out.
    """
    async with _turns():
        yield


def get_db(_turn: Annotated[None, Depends(request_turn)]) -> Iterator[Session]:
    """FastAPI dependency yielding one session per request."""
    with get_sessionmaker()() as session:
        yield session


def for_update[*Ts](
    query: Select[*Ts], *, of: Any = None, skip_locked: bool = False
) -> Select[*Ts]:
    """Lock the rows of a query until the transaction ends, and read them as they are by then.

    While a request waits for the lock, someone else may change a row that it has already loaded.
    Without `populate_existing` it would decide on the old values.
    """
    locked = query.with_for_update(of=of, skip_locked=skip_locked)
    return locked.execution_options(populate_existing=True)


def check_database() -> bool:
    """Return True if the database answers a trivial query."""
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return False
    return True
