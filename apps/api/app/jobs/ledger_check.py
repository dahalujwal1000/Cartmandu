"""Check once a day that the money of every order adds up (ADR 0006).

Run once by hand with `make check-ledger` (python -m app.jobs.ledger_check). It also runs in the
background every `LEDGER_CHECK_HOURS` (0 turns that off).
"""

import logging
from datetime import timedelta

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.modules.escrow import books

log = logging.getLogger(__name__)
FIRST_RUN_SECONDS = 120.0


def run_once(*, always: bool = False) -> dict[str, int] | None:
    every = timedelta(hours=0 if always else get_settings().ledger_check_hours)
    with get_sessionmaker()() as session:
        check = books.check_if_due(session, every=every)
        if check is None:
            return None
        session.commit()
        return {"orders": check.orders, "problem_orders": check.problem_orders}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(run_once(always=True))
