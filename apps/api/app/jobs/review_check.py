"""Check new and edited reviews with the fake-review detector (ADR 0019).

Run once by hand with `make check-reviews` (python -m app.jobs.review_check). The API also runs
it in a background thread every `REVIEW_CHECK_SECONDS` (0 turns that off). Two API workers can
check at the same time safely: each review row is locked with SKIP LOCKED.
"""

import logging
from dataclasses import asdict
from datetime import UTC, datetime

from app.core.db import get_sessionmaker
from app.modules.reviews import fraud

log = logging.getLogger(__name__)


def run_once() -> fraud.CheckReport:
    with get_sessionmaker()() as session:
        return fraud.check_pending(session, now=datetime.now(UTC))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
