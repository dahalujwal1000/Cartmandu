"""Delete photo uploads nothing used within 24 hours (ADR 0023).

The API runs it in a background thread every `MEDIA_SWEEP_MINUTES` (0 turns that off); run once
by hand with `python -m app.jobs.media_sweep`.
"""

import logging
from datetime import UTC, datetime

from app.core.db import get_sessionmaker
from app.modules.media import service

log = logging.getLogger(__name__)


def run_once() -> int:
    with get_sessionmaker()() as session:
        return service.sweep(session, now=datetime.now(UTC))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print({"deleted": run_once()})
