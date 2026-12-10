"""Price-drop and back-in-stock alerts for wishlists (M6).

The API runs it in a background thread every `WISHLIST_ALERT_MINUTES` (0 turns that off); run
once by hand with `python -m app.jobs.wishlist_alerts`.
"""

import logging
from dataclasses import asdict
from datetime import UTC, datetime

from app.core.db import get_sessionmaker
from app.modules.wishlist import service

log = logging.getLogger(__name__)


def run_once() -> service.AlertRun:
    with get_sessionmaker()() as session:
        return service.check_alerts(session, now=datetime.now(UTC))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
