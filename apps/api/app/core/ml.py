"""Client for the ML service (AGENTS.md 9.3). Only the API calls it, never the browser.

Every caller owns its fallback (AGENTS.md 9.5): this module only reports that the service could
not answer in time, and never raises anything but MlUnavailable.
"""

import json
from typing import Any
from urllib import error, request

from app.core.config import get_settings


class MlUnavailable(Exception):  # noqa: N818 - reads better at the call sites than ...Error
    """Not configured, unreachable, too slow, or answered with something that is not JSON."""


def post_json(path: str, payload: dict[str, Any], *, timeout_ms: int) -> dict[str, Any]:
    return _call(path, json.dumps(payload).encode(), timeout_ms)


def get_json(path: str, *, timeout_ms: int) -> dict[str, Any]:
    return _call(path, None, timeout_ms)


def _call(path: str, data: bytes | None, timeout_ms: int) -> dict[str, Any]:
    base = get_settings().ml_service_url.rstrip("/")
    if not base:
        raise MlUnavailable("ML_SERVICE_URL is not set")
    req = request.Request(  # noqa: S310 - the URL comes from settings, not from a user
        f"{base}{path}",
        data=data,
        headers={"Content-Type": "application/json"} if data is not None else {},
        method="POST" if data is not None else "GET",
    )
    try:
        # The timeout applies to connecting and to each read; the answer is a few hundred bytes.
        with request.urlopen(req, timeout=timeout_ms / 1000) as response:  # noqa: S310
            body = json.loads(response.read())
    except (error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise MlUnavailable(str(exc) or type(exc).__name__) from exc
    if not isinstance(body, dict):
        raise MlUnavailable("unexpected response")
    return body
