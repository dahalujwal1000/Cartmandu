"""Background jobs for a server that sleeps while nobody is there, such as the hosted demo.

A job that looked for work every minute would keep that server awake and use up its allowance. So
a request starts the jobs that are due, a little later and one after another: the visitor's own
pages come first, and without visitors nothing runs. The advisory lock of `worker.run_locked`
still keeps two servers from running the same job at once.
"""

import logging
import threading
import time
from collections.abc import Callable, Sequence

from starlette.types import ASGIApp, Receive, Scope, Send

from app.jobs.worker import Job, run_locked

log = logging.getLogger(__name__)

SETTLE_SECONDS = 15.0


class JobsAfterVisits:
    """ASGI middleware. Every job is due at the first request after a start, and then again after
    its own interval."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        jobs: Sequence[Job],
        settle_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.app = app
        self._jobs = jobs
        self._settle_seconds = settle_seconds
        self._clock = clock
        self._due = {job.name: clock() for job in jobs}
        self._busy = threading.Lock()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            self.visited()
        await self.app(scope, receive, send)

    def visited(self) -> threading.Thread | None:
        """Start the jobs that are due, unless some are still running."""
        if min(self._due.values(), default=float("inf")) > self._clock():
            return None
        if not self._busy.acquire(blocking=False):
            return None
        thread = threading.Thread(target=self._run_due, name="jobs-after-visit", daemon=True)
        thread.start()
        return thread

    def _run_due(self) -> None:
        try:
            time.sleep(self._settle_seconds)
            for job in self._jobs:
                if self._due[job.name] > self._clock():
                    continue
                try:
                    run_locked(job)
                except Exception:  # the next job still runs, and this one again when it is due
                    log.exception("%s failed", job.name)
                self._due[job.name] = self._clock() + job.every_seconds
        finally:
            self._busy.release()
