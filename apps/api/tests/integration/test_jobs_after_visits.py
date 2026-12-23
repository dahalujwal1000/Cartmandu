"""The jobs of a server that sleeps while nobody is there run after a visit (ADR 0031)."""

import os
import subprocess
import sys
import threading
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.jobs import visits, worker
from app.jobs.worker import Job
from app.main import create_app

REPO = Path(__file__).parents[4]
A_MINUTE = 60.0
AN_HOUR = 3600.0


class Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


async def _app(*_: object) -> None: ...


def after_visits(clock: Clock, *jobs: Job) -> visits.JobsAfterVisits:
    return visits.JobsAfterVisits(_app, jobs=list(jobs), settle_seconds=0, clock=clock)


def visit(server: visits.JobsAfterVisits) -> bool:
    """A request arrives. True if it started jobs, which are done when this returns."""
    started = server.visited()
    if started is not None:
        started.join(timeout=10)
        assert not started.is_alive()
    return started is not None


def test_the_first_visit_after_a_start_runs_every_job_once() -> None:
    ran: list[str] = []
    server = after_visits(
        Clock(),
        Job("visit-often", lambda: ran.append("often"), A_MINUTE),
        Job("visit-rare", lambda: ran.append("rare"), AN_HOUR),
    )
    assert visit(server)
    assert ran == ["often", "rare"]


def test_the_next_visits_run_only_what_is_due_again() -> None:
    ran: list[str] = []
    clock = Clock()
    server = after_visits(
        clock,
        Job("visit-often", lambda: ran.append("often"), A_MINUTE),
        Job("visit-rare", lambda: ran.append("rare"), AN_HOUR),
    )
    visit(server)
    clock.now += A_MINUTE - 1
    assert not visit(server)
    clock.now += 1
    assert visit(server)
    assert ran == ["often", "rare", "often"]


def test_a_job_that_fails_stops_no_other_and_is_tried_again() -> None:
    ran: list[str] = []

    def boom() -> None:
        ran.append("bad")
        raise RuntimeError("bad round")

    clock = Clock()
    server = after_visits(
        clock,
        Job("visit-bad", boom, A_MINUTE),
        Job("visit-good", lambda: ran.append("good"), A_MINUTE),
    )
    visit(server)
    clock.now += A_MINUTE
    visit(server)
    assert ran == ["bad", "good", "bad", "good"]


def test_a_visit_starts_nothing_while_jobs_are_running() -> None:
    begun, go_on = threading.Event(), threading.Event()

    def slow() -> None:
        begun.set()
        go_on.wait(timeout=10)

    server = after_visits(Clock(), Job("visit-slow", slow, A_MINUTE))
    first = server.visited()
    assert first is not None
    assert begun.wait(timeout=10)
    assert server.visited() is None
    go_on.set()
    first.join(timeout=10)


@pytest.fixture
def setting(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[str, str], None]]:
    def choose(run_jobs: str, on_visit: str) -> None:
        monkeypatch.setenv("RUN_JOBS", run_jobs)
        monkeypatch.setenv("JOBS_ON_VISIT", on_visit)
        get_settings.cache_clear()

    yield choose
    monkeypatch.undo()
    get_settings.cache_clear()


@pytest.mark.parametrize(
    ("run_jobs", "on_visit", "expected"),
    [("false", "true", True), ("false", "false", False), ("true", "true", False)],
    ids=["asleep between visits", "a worker does it", "the server does it all the time"],
)
def test_a_request_starts_the_jobs_only_where_nothing_else_does(
    setting: Callable[[str, str], None],
    monkeypatch: pytest.MonkeyPatch,
    run_jobs: str,
    on_visit: str,
    expected: bool,
) -> None:
    ran = threading.Event()
    monkeypatch.setattr(visits, "SETTLE_SECONDS", 0)
    monkeypatch.setattr(worker, "jobs", lambda _: [Job("visit-any", ran.set, A_MINUTE)])
    setting(run_jobs, on_visit)
    with TestClient(create_app()) as client:
        assert client.get("/api/v1/health").status_code == 200
    assert ran.wait(timeout=5 if expected else 0.3) is expected


def test_the_hosted_demo_runs_its_jobs_after_visits(tmp_path: Path) -> None:
    server = tmp_path / "uvicorn"  # stands in for the real one and shows what it was given
    server.write_text('#!/bin/sh\necho "$RUN_JOBS $JOBS_ON_VISIT"\n')
    server.chmod(0o755)
    run = subprocess.run(  # noqa: S603 - this repository's own script
        [sys.executable, str(REPO / "infra/railway/start.py")],
        env={
            "PATH": f"{tmp_path}:{os.environ['PATH']}",
            "PUBLIC_ORIGIN": "https://shop.example",
            "DATABASE_URL": "postgresql://nobody@localhost/none",
            "JWT_SECRET": "x" * 40,
        },
        capture_output=True,
        text=True,
        check=True,
    )
    assert run.stdout.split() == ["false", "true"]
