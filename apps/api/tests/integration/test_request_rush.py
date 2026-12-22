"""Many requests at the same moment must all be answered.

On 2026-12-22 a rush of requests froze the API for 30 seconds and more: every thread waited for a
database connection, and the requests that had one waited for a thread to finish in.
"""

import asyncio
from collections import Counter
from collections.abc import Iterator

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from app.core import db
from app.core.deps import DbSession

RUSH = 120  # far more than the 40 threads and 15 connections of one process


@pytest.fixture
def busy_app(engine: Engine, monkeypatch: pytest.MonkeyPatch) -> Iterator[FastAPI]:
    """Two routes on the real session dependency, with the real pool, but one that gives up on a
    connection after 2 seconds instead of 30."""
    impatient = create_engine(
        engine.url, pool_size=db.POOL_SIZE, max_overflow=db.POOL_OVERFLOW, pool_timeout=2
    )
    monkeypatch.setattr(db, "get_sessionmaker", lambda: sessionmaker(bind=impatient))
    app = FastAPI()

    @app.get("/works")
    def works(session: DbSession) -> dict[str, bool]:
        session.execute(text("SELECT pg_sleep(0.02)"))
        return {"ok": True}

    @app.get("/fails")
    def fails(session: DbSession) -> dict[str, bool]:
        session.execute(text("SELECT 1"))
        raise RuntimeError("broken on purpose")

    db._turns.cache_clear()  # each test has its own event loop
    yield app
    db._turns.cache_clear()
    impatient.dispose()


def rush(app: FastAPI, *paths: str) -> Counter[int]:
    """Send all the requests at once and count the status codes of the answers."""

    async def send() -> list[httpx.Response]:
        transport = httpx.ASGITransport(app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await asyncio.gather(*(client.get(path, timeout=30) for path in paths))

    return Counter(response.status_code for response in asyncio.run(send()))


def test_answers_every_request_of_a_rush(busy_app: FastAPI) -> None:
    assert rush(busy_app, *["/works"] * RUSH) == {200: RUSH}


def test_a_failed_request_makes_room_for_the_next(busy_app: FastAPI) -> None:
    answers = rush(busy_app, *["/fails"] * RUSH, "/works")

    assert answers == {500: RUSH, 200: 1}
