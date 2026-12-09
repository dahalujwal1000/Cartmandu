"""Time out unpaid payments (T6) and retry refunds, once or every few seconds in the API.

Run once by hand with `make expire-payments` (python -m app.jobs.payment_sweep). The API also
runs it in a background thread every `PAYMENT_SWEEP_SECONDS` (0 turns that off). Two API
workers can sweep at the same time safely: each payment row is locked with SKIP LOCKED.
"""

import logging
import threading
from dataclasses import asdict

from app.core.db import get_sessionmaker
from app.modules.payments import service as payments_service

log = logging.getLogger(__name__)


def run_once() -> payments_service.SweepReport:
    with get_sessionmaker()() as session:
        return payments_service.expire_stale(session)


def start_background(interval_seconds: int) -> threading.Event:
    """Sweep every `interval_seconds` in a daemon thread; set the returned event to stop."""
    stop = threading.Event()

    def loop() -> None:
        while not stop.wait(interval_seconds):
            try:
                report = run_once()
            except Exception:  # keep sweeping after a bad round (database restart, etc.)
                log.exception("payment sweep failed")
                continue
            if any(asdict(report).values()):
                log.info("payment sweep: %s", asdict(report))

    threading.Thread(target=loop, name="payment-sweep", daemon=True).start()
    return stop


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
