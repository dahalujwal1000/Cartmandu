"""Forecast demand for every listing (R26, ADR 0020).

Run once by hand with `make forecast` (python -m app.jobs.forecast_batch). The API also runs it
in a background thread a minute after starting and then every `FORECAST_BATCH_HOURS` (0 turns
that off).
"""

import logging
import threading
from dataclasses import asdict
from datetime import UTC, datetime

from app.core.db import get_sessionmaker
from app.modules.forecasts import service

log = logging.getLogger(__name__)
FIRST_RUN_SECONDS = 60.0


def run_once() -> service.BatchReport:
    with get_sessionmaker()() as session:
        return service.run_batch(session, now=datetime.now(UTC))


def start_background(
    interval_hours: float, first_run_seconds: float = FIRST_RUN_SECONDS
) -> threading.Event:
    """Run after `first_run_seconds`, then every `interval_hours`, in a daemon thread; set the
    returned event to stop."""
    stop = threading.Event()

    def loop() -> None:
        wait = first_run_seconds
        while not stop.wait(wait):
            wait = interval_hours * 3600
            try:
                log.info("forecast batch: %s", asdict(run_once()))
            except Exception:  # keep going after a bad run (database restart, etc.)
                log.exception("forecast batch failed")

    threading.Thread(target=loop, name="forecast-batch", daemon=True).start()
    return stop


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
