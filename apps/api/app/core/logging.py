"""Send the app's own log lines (logger "app.*") to stderr, so they show in `make logs`.

Uvicorn configures only its own loggers; without this, INFO lines from the app (such as the
development delivery code, AGENTS.md 8.4) would be dropped. Every line carries the id of the
request it belongs to (the X-Request-ID header, ADR 0021), or "-" for background jobs.
"""

import json
import logging
from datetime import UTC, datetime

_MARKER = "_cartmandu_handler"
FORMAT = "%(asctime)s %(levelname)s %(name)s [%(request_id)s]: %(message)s"


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        from app.core.middleware import request_id_var  # here, to avoid an import cycle

        if not hasattr(record, "request_id"):
            record.request_id = request_id_var.get()
        return True


class JsonFormatter(logging.Formatter):
    """One JSON object per line (M13): easy to search with `jq`, and the request id is a field.
    There is no external error service, so nothing leaves the server (privacy)."""

    def format(self, record: logging.LogRecord) -> str:
        line = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "request_id": getattr(record, "request_id", "-"),
            "message": record.getMessage(),
        }
        if record.exc_info:
            line["exception"] = self.formatException(record.exc_info)
        return json.dumps(line, ensure_ascii=False)


def configure_logging(json_lines: bool = False) -> None:
    logger = logging.getLogger("app")
    if any(getattr(h, _MARKER, False) for h in logger.handlers):
        return  # already configured (create_app runs more than once in tests)
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter() if json_lines else logging.Formatter(FORMAT))
    handler.addFilter(RequestIdFilter())
    setattr(handler, _MARKER, True)
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.disabled = False
