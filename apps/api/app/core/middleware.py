"""Cross-cutting HTTP middleware: request ids, the request guard and security headers (ADR 0021)."""

import json
import re
import uuid
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from typing import Any

from fastapi import FastAPI, Request, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import get_settings
from app.core.errors import PROBLEM_MEDIA_TYPE

REQUEST_ID_HEADER = "X-Request-ID"
_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9\-]{1,64}$")

# The id of the request being handled, for log lines (app/core/logging.py); "-" outside one.
request_id_var: ContextVar[str] = ContextVar("request_id", default="-")

# The largest request body accepted anywhere. The biggest legitimate one is a seller's CSV
# import, capped at 1 MB by its own check (sellers/csv_import.py).
MAX_BODY_BYTES = 2_000_000
# The exceptions, up to 5 MB by their own check: a photo (ADR 0023), also as proof for an order
# (ADR 0042), and a seller's PAN/VAT certificate (N12), a photo or a PDF. These are binary, so
# NUL bytes are normal there; Pillow decodes and re-encodes photos before anything is stored.
UPLOAD_PATHS = re.compile(
    r"/api/v1/(media|seller/kyc-document|(seller/)?orders/[0-9a-fA-F-]{36}/photos)"
)
MAX_UPLOAD_BYTES = 5_100_000

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    # The API returns JSON only: nothing in a response may load, run or be framed.
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    # Answers carry personal data (orders, addresses): never keep them in shared caches.
    "Cache-Control": "no-store",
}
HSTS = "max-age=31536000; includeSubDomains"
# Swagger UI loads its script and styles from a CDN, so it cannot run under the API's policy.
# It exists only outside production (app/main.py).
DOCS_PATH = "/api/docs"


class RequestGuard:
    """Refuse, before any route runs, what no endpoint accepts and the database would choke on:

    - a NUL character in the path, the query string or the body. PostgreSQL text cannot hold
      one, so it used to surface as a 500 deep in a query;
    - a body over MAX_BODY_BYTES, checked against Content-Length and again while reading, so a
      huge upload is never held in memory.

    Pure ASGI, so the body it has read is handed on unchanged to the route.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        query: bytes = scope.get("query_string", b"")
        if "\x00" in scope.get("path", "") or b"%00" in query or b"\x00" in query:
            await _problem(
                scope,
                send,
                400,
                "invalid_characters",
                "The request contains a character that is not allowed",
            )
            return
        if scope.get("method") not in ("POST", "PUT", "PATCH", "DELETE"):
            await self.app(scope, receive, send)
            return

        upload = scope.get("method") == "POST" and bool(
            UPLOAD_PATHS.fullmatch(scope.get("path", ""))
        )
        limit = MAX_UPLOAD_BYTES if upload else MAX_BODY_BYTES
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}
        declared = headers.get("content-length", "")
        if declared.isdigit() and int(declared) > limit:
            await _problem(scope, send, 413, "payload_too_large", "The request is too large")
            return
        chunks: list[bytes] = []
        size = 0
        more = True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            size += len(chunk)
            if size > limit:
                await _problem(scope, send, 413, "payload_too_large", "The request is too large")
                return
            chunks.append(chunk)
            more = message.get("more_body", False)
        body = b"".join(chunks)
        # In JSON a NUL is written as the escape \u0000; anywhere else it is a raw byte.
        if not upload and (b"\x00" in body or b"\\u0000" in body):
            await _problem(
                scope,
                send,
                400,
                "invalid_characters",
                "The request contains a character that is not allowed",
            )
            return

        sent = False

        async def replay() -> Message:
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)


async def _problem(scope: Scope, send: Send, status: int, code: str, title: str) -> None:
    """A problem+json answer (the shape of app/core/errors.py), sent without the app."""
    body = json.dumps(
        {
            "type": "about:blank",
            "title": title,
            "status": status,
            "detail": title,
            "code": code,
            "instance": scope.get("path", ""),
        }
    ).encode()
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", PROBLEM_MEDIA_TYPE.encode()),
                (b"content-length", str(len(body)).encode()),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


def register_middleware(app: FastAPI) -> None:
    """Request ids and security headers, outermost. app/main.py adds RequestGuard before CORS,
    so the guard is innermost and its refusals still get CORS, request-id and these headers."""
    production = get_settings().app_env == "production"

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        incoming = request.headers.get(REQUEST_ID_HEADER, "")
        request_id = incoming if _SAFE_REQUEST_ID.match(incoming) else str(uuid.uuid4())
        request.state.request_id = request_id
        token = request_id_var.set(request_id)
        try:
            response = await call_next(request)
        finally:
            request_id_var.reset(token)
        response.headers[REQUEST_ID_HEADER] = request_id
        headers: dict[str, Any] = dict(SECURITY_HEADERS)
        if request.url.path == DOCS_PATH:
            del headers["Content-Security-Policy"]
        if production:  # browsers remember HSTS, so only where the site is served over HTTPS
            headers["Strict-Transport-Security"] = HSTS
        for header, value in headers.items():
            response.headers.setdefault(header, value)
        return response
