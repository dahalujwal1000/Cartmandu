"""Send the app's own log lines (logger "app.*") to stderr, so they show in `make logs`.

Uvicorn configures only its own loggers; without this, INFO lines from the app (such as the
development delivery code, AGENTS.md 8.4) would be dropped. Structured JSON logs for other
environments come with Phase 5 hardening (AGENTS.md section 12).
"""

import logging

_MARKER = "_cartmandu_handler"


def configure_logging() -> None:
    logger = logging.getLogger("app")
    if any(getattr(h, _MARKER, False) for h in logger.handlers):
        return  # already configured (create_app runs more than once in tests)
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    setattr(handler, _MARKER, True)
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.disabled = False
