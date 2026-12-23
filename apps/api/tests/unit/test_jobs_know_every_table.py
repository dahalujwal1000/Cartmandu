"""A job started on its own (`python -m app.jobs.…`, the worker container) must know every table.

SQLAlchemy cannot write an order while the table behind one of its foreign keys is unknown. The
API knows them all through its routers, so only a fresh process shows what a job is missing.
"""

import subprocess
import sys

from app.core.db import Base
from app.modules import load_models


def test_a_job_on_its_own_knows_every_table() -> None:
    load_models()
    code = "import app.jobs; from app.core.db import Base; print(*Base.metadata.tables)"
    run = subprocess.run(  # noqa: S603 - our own interpreter, no input from outside
        [sys.executable, "-c", code], capture_output=True, text=True, check=True
    )
    assert set(run.stdout.split()) == set(Base.metadata.tables)
