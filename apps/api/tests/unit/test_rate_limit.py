from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from app.core.rate_limit import RateLimiter


def test_shared_workers(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_DB", str(tmp_path / "limits.db"))
    now = [100.0]
    monkeypatch.setattr("app.core.rate_limit.time.time", lambda: now[0])
    workers = [RateLimiter("login", 3, 60) for _ in range(2)]
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda i: workers[i % 2].hit("a"), range(10)))
    assert results.count(None) == 3
    assert workers[0].retry_after("a") == 60
    assert workers[1].hit("b") is None
    assert RateLimiter("cart", 3, 60).hit("a") is None
    now[0] += 60
    assert workers[1].retry_after("a") is None
    assert workers[0].hit("a") is None


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_allows_up_to_limit_then_blocks_with_retry_after() -> None:
    clock = FakeClock()
    limiter = RateLimiter("t1", limit=3, window_seconds=60, clock=clock)

    assert [limiter.hit("ip") for _ in range(3)] == [None, None, None]
    clock.now += 10
    assert limiter.hit("ip") == 50  # oldest hit leaves the window in 50 s


def test_window_slides() -> None:
    clock = FakeClock()
    limiter = RateLimiter("t2", limit=1, window_seconds=60, clock=clock)

    assert limiter.hit("ip") is None
    clock.now += 60
    assert limiter.hit("ip") is None


def test_keys_are_independent() -> None:
    limiter = RateLimiter("t3", limit=1, window_seconds=60, clock=FakeClock())

    assert limiter.hit("a") is None
    assert limiter.hit("b") is None
    assert limiter.hit("a") is not None


def test_reset_clears_history() -> None:
    limiter = RateLimiter("t4", limit=1, window_seconds=60, clock=FakeClock())
    limiter.hit("a")

    limiter.reset()

    assert limiter.hit("a") is None


def test_retry_after_looks_without_counting() -> None:
    now = [0.0]
    limiter = RateLimiter("peek", limit=2, window_seconds=10, clock=lambda: now[0])
    assert limiter.retry_after("k") is None
    limiter.hit("k")
    assert limiter.retry_after("k") is None
    limiter.hit("k")
    assert limiter.retry_after("k") == 10
    assert limiter.retry_after("k") == 10  # looking twice records nothing
    now[0] = 10.5
    assert limiter.retry_after("k") is None
