"""Remind sellers of orders to send, and end the ones they did not send in time (ADR 0041).

Run once by hand with `make late-orders` (python -m app.jobs.ship_deadline). It also runs in the
background every `SHIP_DEADLINE_MINUTES` (0 turns that off).
"""

import logging
from dataclasses import asdict

from app.core.db import get_sessionmaker
from app.modules.orders import unsent

log = logging.getLogger(__name__)


def run_once() -> unsent.UnsentReport:
    with get_sessionmaker()() as session:
        return unsent.sweep(session)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asdict(run_once()))
