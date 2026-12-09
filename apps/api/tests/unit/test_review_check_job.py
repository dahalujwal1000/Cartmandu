"""The background job around the fake-review check (ADR 0019): it keeps going after a bad round."""

import logging
import threading
from contextlib import nullcontext
from datetime import datetime
from typing import Any

import pytest

from app.jobs import review_check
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
            # The loop logs a round's report before it starts the next round, so by the third
            # call the second round's line is written (checking right after the second call
            # raced the logging thread).
            done.set()
        return fraud.CheckReport(checked=1, held=1)

    monkeypatch.setattr(review_check, "run_once", run_once)
    with caplog.at_level(logging.INFO, logger="app.jobs.review_check"):
        stop = review_check.start_background(0)
        assert done.wait(5)
        stop.set()
    assert "review check failed" in caplog.text
    assert "'held': 1" in caplog.text
