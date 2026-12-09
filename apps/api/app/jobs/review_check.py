"""Check new and edited reviews with the fake-review detector (ADR 0019).

Run once by hand with `make check-reviews` (python -m app.jobs.review_check). The API also runs
it in a background thread every `REVIEW_CHECK_SECONDS` (0 turns that off). Two API workers can
check at the same time safely: each review row is locked with SKIP LOCKED.
"""

import logging
import threading
from dataclasses import asdict
from datetime import UTC, datetime

from app.core.db import get_sessionmaker
from app.modules.reviews import fraud

log = logging.getLogger(__name__)


def run_once() -> fraud.CheckReport:
    with get_sessionmaker()() as session:
        return fraud.check_pending(session, now=datetime.now(UTC))


def start_background(interval_seconds: int) -> threading.Event:
    """Check every `interval_seconds` in a daemon thread; set the returned event to stop."""
    stop = threading.Event()

    def loop() -> None:
        while not stop.wait(interval_seconds):
            try:
                report = run_once()
            except Exception:  # keep checking after a bad round (database restart, etc.)
                log.exception("review check failed")
                continue
            if report.checked or report.held:
                log.info("review check: %s", asdict(report))

    threading.Thread(target=loop, name="review-check", daemon=True).start()
    return stop


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
