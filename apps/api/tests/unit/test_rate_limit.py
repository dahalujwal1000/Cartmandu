from app.core.rate_limit import RateLimiter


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
