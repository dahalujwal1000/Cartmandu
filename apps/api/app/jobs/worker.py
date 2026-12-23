"""Every background job in one place (M13, ADR 0031).

The API starts these in daemon threads unless `RUN_JOBS=false`; production sets that and runs
`python -m app.jobs.worker` in its own container instead. Each round takes a Postgres advisory
lock named after the job, so with several API processes, or an API and a worker, only one copy
of a job runs at a time; the others skip that round.
"""

import logging
import signal
import threading
import zlib
from collections.abc import Callable
from dataclasses import asdict, dataclass, is_dataclass
from typing import Any

from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.core.db import get_engine
from app.jobs import (
    forecast_batch,
    ledger_check,
    media_sweep,
    payment_sweep,
    review_check,
    ship_deadline,
    wishlist_alerts,
)

log = logging.getLogger("app.jobs.worker")  # not __name__: that is "__main__" under -m


@dataclass(frozen=True)
class Job:
    name: str
    run_once: Callable[[], Any]
    every_seconds: float
    first_after_seconds: float | None = None  # default: one interval after start


def jobs(settings: Settings) -> list[Job]:
    """The jobs that are on (an interval of 0 turns one off)."""
    candidates = [
        Job("payment-sweep", payment_sweep.run_once, settings.payment_sweep_seconds),
        Job("ship-deadline", ship_deadline.run_once, settings.ship_deadline_minutes * 60),
        # Fake-review checks run after publishing, never in the request (AGENTS.md 9.5).
        Job("review-check", review_check.run_once, settings.review_check_seconds),
        # Forecasts are a batch; the panel shows the last one if a run fails (AGENTS.md 9.5).
        Job(
            "forecast-batch",
            forecast_batch.run_once,
            settings.forecast_batch_hours * 3600,
            first_after_seconds=forecast_batch.FIRST_RUN_SECONDS,
        ),
        Job("media-sweep", media_sweep.run_once, settings.media_sweep_minutes * 60),
        Job(
            "ledger-check",
            ledger_check.run_once,
            settings.ledger_check_hours * 3600,
            first_after_seconds=ledger_check.FIRST_RUN_SECONDS,
        ),
        Job("wishlist-alerts", wishlist_alerts.run_once, settings.wishlist_alert_minutes * 60),
    ]
    return [job for job in candidates if job.every_seconds > 0]


def lock_key(name: str) -> int:
    """A stable 32-bit key per job name (pg_try_advisory_lock takes a bigint)."""
    return zlib.crc32(f"cartmandu-job:{name}".encode())


def run_locked(job: Job) -> bool:
    """Run one round if no other process holds the job's lock. True if it ran."""
    with get_engine().connect() as conn:
        key = lock_key(job.name)
        if not conn.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": key}):
            conn.rollback()
            return False
        conn.commit()  # end the transaction; the session-level lock stays until unlocked
        try:
            result = job.run_once()
        finally:
            conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": key})
            conn.commit()
    summary = asdict(result) if is_dataclass(result) and not isinstance(result, type) else result
    if summary:
        log.info("%s: %s", job.name, summary)
    return True


def _loop(job: Job, stop: threading.Event) -> None:
    wait = job.first_after_seconds if job.first_after_seconds is not None else job.every_seconds
    while not stop.wait(wait):
        wait = job.every_seconds
        try:
            run_locked(job)
        except Exception:  # keep going after a bad round (database restart, etc.)
            log.exception("%s failed", job.name)


def start_all(settings: Settings) -> threading.Event:
    """Start one daemon thread per job; set the returned event to stop them all."""
    stop = threading.Event()
    for job in jobs(settings):
        threading.Thread(target=_loop, args=(job, stop), name=job.name, daemon=True).start()
    return stop


def main() -> None:  # pragma: no cover - the container entry point
    from app.core.logging import configure_logging

    settings = get_settings()
    configure_logging(json_lines=settings.log_format == "json")
    stop = start_all(settings)
    names = ", ".join(job.name for job in jobs(settings)) or "none"
    log.info("worker started: %s", names)
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    stop.wait()
    log.info("worker stopped")


if __name__ == "__main__":
    main()
