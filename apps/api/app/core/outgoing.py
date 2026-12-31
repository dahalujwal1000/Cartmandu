"""One POST to an outside service, on the standard library: for phones (push) and email."""

import json
from typing import Any
from urllib import error, request

TIMEOUT_SECONDS = 10


def post_json(url: str, headers: dict[str, str], body: bytes) -> tuple[int, Any]:
    """The status and the JSON of the answer. Raises OSError when there is none."""
    req = request.Request(url, data=body, headers=headers)  # noqa: S310 - callers' fixed https URLs
    try:
        with request.urlopen(req, timeout=TIMEOUT_SECONDS) as answer:  # noqa: S310
            status, raw = answer.status, answer.read()
    except error.HTTPError as exc:
        status, raw = exc.code, exc.read()
    try:
        return status, json.loads(raw or b"{}")
    except ValueError:
        return status, {}
