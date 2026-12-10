"""Forecast demand for every listing (R26, ADR 0020).

Run once by hand with `make forecast` (python -m app.jobs.forecast_batch). The API also runs it
in a background thread a minute after starting and then every `FORECAST_BATCH_HOURS` (0 turns
that off).
"""

import logging
from dataclasses import asdict
from datetime import UTC, datetime

from app.core.db import get_sessionmaker
from app.modules.forecasts import service

log = logging.getLogger(__name__)
FIRST_RUN_SECONDS = 60.0


def run_once() -> service.BatchReport:
    with get_sessionmaker()() as session:
        return service.run_batch(session, now=datetime.now(UTC))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
