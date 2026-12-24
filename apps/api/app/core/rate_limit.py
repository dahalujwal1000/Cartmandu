"""Sliding windows shared by workers in one container when RATE_LIMIT_DB is set.

Keys: signed-in routes count per user (`app/modules/auth/dependencies.py: limit_per_user`), so
one person cannot use up anyone else's allowance; public routes count per client address. Behind
a proxy every client shares the proxy's address unless the server is told to trust its
X-Forwarded-For (ADR 0021), so sign-in also counts failures per account.
"""

import hashlib
import math
import os
import sqlite3
import threading
import time
from collections import deque
from collections.abc import Callable
from functools import lru_cache

from fastapi import Request

from app.core.errors import TooManyRequestsError

_registry: list["RateLimiter"] = []
# Queue local writers before entering SQLite so threads do not contend in its busy handler.
_writer = threading.Lock()


@lru_cache(maxsize=1)
def _connection(path: str, pid: int) -> sqlite3.Connection:
    """Reuse one connection per process. The caller holds _writer across the transaction."""
    db = sqlite3.connect(path, check_same_thread=False)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("CREATE TABLE IF NOT EXISTS hits (bucket BLOB, expires REAL)")
    db.execute("CREATE INDEX IF NOT EXISTS by_expiry ON hits(expires)")
    db.execute("CREATE INDEX IF NOT EXISTS by_bucket ON hits(bucket)")
    return db


class RateLimiter:
    def __init__(
        self,
        name: str,
        limit: int,
        window_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.name = name
        self.limit = limit
        self.window_seconds = window_seconds
        self._clock = clock
        self._database = os.getenv("RATE_LIMIT_DB")
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        _registry.append(self)

    def _shared(self, key: str, *, record: bool) -> float | None:
        if not self._database:
            raise RuntimeError("Missing shared rate limit database path")
        # Do not store raw account identifiers. Serialize the count and insert across workers.
        bucket = hashlib.sha256(f"{self.name}\0{key}".encode()).digest()
        with _writer, _connection(self._database, os.getpid()) as db:
            db.execute("BEGIN IMMEDIATE")
            now = time.time()
            db.execute("DELETE FROM hits WHERE expires <= ?", (now,))
            count, first = db.execute(
                "SELECT COUNT(*), MIN(expires) FROM hits WHERE bucket = ?", (bucket,)
            ).fetchone()
            if count >= self.limit:
                return float(first) - now
            if record:
                db.execute("INSERT INTO hits VALUES (?, ?)", (bucket, now + self.window_seconds))
        return None

    def hit(self, key: str) -> float | None:
        """Record a request. Return seconds to wait if the limit is exceeded, else None."""
        if self._database:
            return self._shared(key, record=True)
        now = self._clock()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= now - self.window_seconds:
                hits.popleft()
            if len(hits) >= self.limit:
                return hits[0] + self.window_seconds - now
            hits.append(now)
            return None

    def retry_after(self, key: str) -> float | None:
        """Seconds to wait if `key` is already at the limit, without recording a request."""
        if self._database:
            return self._shared(key, record=False)
        now = self._clock()
        with self._lock:
            hits = self._hits.get(key)
            if not hits:
                return None
            while hits and hits[0] <= now - self.window_seconds:
                hits.popleft()
            return hits[0] + self.window_seconds - now if len(hits) >= self.limit else None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def dependency(self) -> Callable[[Request], None]:
        """A FastAPI dependency that limits by client IP."""

        def check(request: Request) -> None:
            client_ip = request.client.host if request.client else "unknown"
            retry_after = self.hit(f"{self.name}:{client_ip}")
            if retry_after is not None:
                raise TooManyRequestsError(retry_after_seconds=max(1, math.ceil(retry_after)))

        return check


class WrongAnswers:
    """Closes a key after a few wrong answers, for public lookups by a number that can be guessed
    and something only its owner should know. Right answers do not count."""

    def __init__(self, name: str, limit: int = 5, window_seconds: float = 900) -> None:
        self._limiter = RateLimiter(name, limit, window_seconds)

    def check(self, *keys: str) -> None:
        waits = [wait for key in keys if (wait := self._limiter.retry_after(key)) is not None]
        if waits:
            raise TooManyRequestsError(retry_after_seconds=max(1, math.ceil(max(waits))))

    def add(self, *keys: str) -> None:
        for key in keys:
            self._limiter.hit(key)


def reset_all_limiters() -> None:
    """Used by tests so limits from one test do not leak into the next."""
    for limiter in _registry:
        limiter.reset()
