"""Background jobs (M13, ADR 0031): one copy of each job at a time, across processes."""

import pytest
from sqlalchemy import text

from app.core.config import Settings
from app.core.db import get_engine
from app.jobs import worker


def test_a_held_lock_skips_the_round() -> None:
    ran: list[int] = []
    job = worker.Job("test-job", lambda: ran.append(1), every_seconds=60)
    key = worker.lock_key(job.name)
    with get_engine().connect() as other:  # another process running the same job
        assert other.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": key})
        assert worker.run_locked(job) is False
        assert ran == []
        other.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": key})
        other.commit()
    assert worker.run_locked(job) is True
    assert ran == [1]


def test_the_lock_is_released_when_a_round_fails() -> None:
    def boom() -> None:
        raise RuntimeError("bad round")

    job = worker.Job("test-fail", boom, every_seconds=60)
    with pytest.raises(RuntimeError):
        worker.run_locked(job)
    ok = worker.Job("test-fail", lambda: None, every_seconds=60)
    assert worker.run_locked(ok) is True


def test_zero_interval_turns_a_job_off() -> None:
    settings = Settings(payment_sweep_seconds=0, wishlist_alert_minutes=0, ship_deadline_minutes=0)
    names = {job.name for job in worker.jobs(settings)}
    assert not {"payment-sweep", "wishlist-alerts", "ship-deadline"} & names
    assert {"review-check", "forecast-batch", "media-sweep"} <= names
    assert len({worker.lock_key(job.name) for job in worker.jobs(Settings())}) == 6
