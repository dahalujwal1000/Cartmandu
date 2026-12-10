"""Time out unpaid payments (T6) and retry refunds, once or every few seconds in the API.

Run once by hand with `make expire-payments` (python -m app.jobs.payment_sweep). The API also
runs it in a background thread every `PAYMENT_SWEEP_SECONDS` (0 turns that off). Two API
workers can sweep at the same time safely: each payment row is locked with SKIP LOCKED.
"""

import logging
from dataclasses import asdict

from app.core.db import get_sessionmaker
from app.modules.payments import service as payments_service

log = logging.getLogger(__name__)


def run_once() -> payments_service.SweepReport:
    with get_sessionmaker()() as session:
        return payments_service.expire_stale(session)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
