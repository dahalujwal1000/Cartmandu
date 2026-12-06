"""In-memory sliding-window rate limiter.

Limits are per API process. That is enough for the single-process demo stack; a shared store
(e.g. Redis) would be needed for several API replicas. See docs/adr/0003-auth-and-sessions.md.
"""

import math
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

from app.core.errors import TooManyRequestsError

_registry: list["RateLimiter"] = []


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
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        _registry.append(self)

    def hit(self, key: str) -> float | None:
        """Record a request. Return seconds to wait if the limit is exceeded, else None."""
        now = self._clock()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= now - self.window_seconds:
                hits.popleft()
            if len(hits) >= self.limit:
                return hits[0] + self.window_seconds - now
            hits.append(now)
            return None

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


def reset_all_limiters() -> None:
    """Used by tests so limits from one test do not leak into the next."""
    for limiter in _registry:
        limiter.reset()
