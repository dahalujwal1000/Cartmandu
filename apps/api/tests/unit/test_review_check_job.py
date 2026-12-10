"""The fake-review job (ADR 0019) and the shared job loop (ADR 0031): it keeps going after a bad
round."""

import logging
import threading
from contextlib import nullcontext
from datetime import datetime
from typing import Any

import pytest

from app.jobs import review_check, worker
from app.modules.reviews import fraud


def test_run_once_checks_with_a_fresh_session(monkeypatch: pytest.MonkeyPatch) -> None:
    session = object()
    seen: list[tuple[object, datetime]] = []

    def check(s: Any, *, now: datetime) -> fraud.CheckReport:
        seen.append((s, now))
        return fraud.CheckReport(checked=2, held=1)

    monkeypatch.setattr(review_check, "get_sessionmaker", lambda: lambda: nullcontext(session))
    monkeypatch.setattr(fraud, "check_pending", check)

    assert review_check.run_once() == fraud.CheckReport(checked=2, held=1)
    assert seen[0][0] is session
    assert seen[0][1].tzinfo is not None


def test_the_background_loop_survives_a_failed_round(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    rounds: list[int] = []
    done = threading.Event()

    def run_once() -> fraud.CheckReport:
        rounds.append(1)
        if len(rounds) == 1:
            raise RuntimeError("database restarting")
        if len(rounds) == 3:
            done.set()  # the second round's line is logged before the third round starts
        return fraud.CheckReport(checked=1, held=1)

    # No database here: run the round without the advisory lock (tested in integration).
    monkeypatch.setattr(worker, "run_locked", lambda job: bool(job.run_once()) or True)
    job = worker.Job("review-check", run_once, every_seconds=0)
    stop = threading.Event()
    with caplog.at_level(logging.INFO, logger="app.jobs.worker"):
        thread = threading.Thread(target=worker._loop, args=(job, stop), daemon=True)
        thread.start()
        assert done.wait(5)
        stop.set()
    assert "review-check failed" in caplog.text
    assert len(rounds) >= 3
