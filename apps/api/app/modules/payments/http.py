"""A small JSON-over-HTTPS client for the gateway adapters, built on the standard library.

Adapters take any `HttpClient`, so tests pass a fake one and never reach the network. Only the
providers' sandbox hosts are ever called (AGENTS.md rule 1); the URLs live in `gateways.py`.
"""

import json
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Protocol
from urllib import error, request


class GatewayUnavailable(Exception):  # noqa: N818 - reads as a condition, like TimeoutError
    """The provider could not be reached, timed out, failed (5xx) or answered with non-JSON."""


@dataclass(frozen=True)
class HttpResponse:
    status: int
    body: dict[str, Any]


class HttpClient(Protocol):
    def __call__(
        self,
        method: str,
        url: str,
        *,
        headers: Mapping[str, str] | None = None,
        json_body: Mapping[str, Any] | None = None,
    ) -> HttpResponse: ...


def urllib_client(timeout_seconds: float) -> HttpClient:
    """Calls with a timeout. 4xx answers are returned (they carry the provider's reason)."""

    def call(
        method: str,
        url: str,
        *,
        headers: Mapping[str, str] | None = None,
        json_body: Mapping[str, Any] | None = None,
    ) -> HttpResponse:
        if not url.startswith("https://"):
            raise GatewayUnavailable("gateway URLs must use HTTPS")
        data = json.dumps(json_body).encode() if json_body is not None else None
        all_headers = {"Accept": "application/json", **(headers or {})}
        if data is not None:
            all_headers["Content-Type"] = "application/json"
        req = request.Request(url, data=data, method=method, headers=all_headers)  # noqa: S310
        try:
            with request.urlopen(req, timeout=timeout_seconds) as resp:  # noqa: S310 - HTTPS only
                status, raw = resp.status, resp.read()
        except error.HTTPError as exc:
            status, raw = exc.code, exc.read()
        except (error.URLError, TimeoutError, OSError) as exc:
            raise GatewayUnavailable(f"could not reach the gateway: {exc}") from exc
        if status >= 500:
            raise GatewayUnavailable(f"the gateway failed with HTTP {status}")
        try:
            body = json.loads(raw or b"{}")
        except ValueError as exc:
            raise GatewayUnavailable(f"the gateway answered HTTP {status} without JSON") from exc
        if not isinstance(body, dict):
            raise GatewayUnavailable(f"the gateway answered HTTP {status} with unexpected JSON")
        return HttpResponse(status, body)

    return call
