"""The ML client and the COD risk fallback (AGENTS.md 9.5: 500 ms, then medium and a warning)."""

import json
import logging
import threading
import time
from collections.abc import Iterator
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

from app.core import ml
from app.core.config import get_settings
from app.modules.checkout import risk
from app.modules.escrow.service import RiskLevel

FEATURES = risk.CodRiskInput(
    order_value_paisa=250_000,
    item_count=1,
    zone="local",
    account_age_days=10,
    is_guest=False,
    phone_verified=True,
    prior_completed=0,
    prior_failed=0,
    address_flags=0,
    night_order=False,
)
GOOD: dict[str, Any] = {
    "level": "high",
    "score": 0.71,
    "reasons": [
        {"code": "previous_failed_deliveries", "text": "..."},
        {"code": "made_up_code", "text": "..."},
        {"code": "high_order_value", "text": "..."},
        {"code": "guest_checkout", "text": "..."},
        {"code": "late_night_order", "text": "..."},
    ],
    "model_version": "cod_risk-1.0.0-20261214abcd1234",
}


class _Server:
    """A local stand-in for the ML service. `reply` decides what each request gets."""

    def __init__(self) -> None:
        self.reply: tuple[int, bytes, float] = (200, json.dumps(GOOD).encode(), 0.0)
        self.received: list[dict[str, Any]] = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                length = int(self.headers["Content-Length"])
                outer.received.append(json.loads(self.rfile.read(length)))
                status, body, delay = outer.reply
                time.sleep(delay)
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self) -> None:
                outer.received.append({"get": self.path})
                status, body, delay = outer.reply
                time.sleep(delay)
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args: object) -> None:
                pass

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> Iterator[_Server]:
    s = _Server()
    monkeypatch.setenv("ML_SERVICE_URL", s.url)
    monkeypatch.setenv("ML_TIMEOUT_MS", "300")
    get_settings.cache_clear()
    yield s
    s.httpd.shutdown()
    monkeypatch.undo()
    get_settings.cache_clear()


def test_a_good_answer_is_used(server: _Server) -> None:
    result = risk.score(FEATURES)
    assert result.level is RiskLevel.HIGH and result.fallback is False
    assert result.score == pytest.approx(0.71)
    # Unknown codes are dropped and at most three are kept, in the scorer's order.
    assert result.reasons == ("previous_failed_deliveries", "high_order_value", "guest_checkout")
    assert result.model_version == "cod_risk-1.0.0-20261214abcd1234"
    assert server.received == [
        {
            "order_value_paisa": 250_000,
            "item_count": 1,
            "zone": "local",
            "account_age_days": 10,
            "is_guest": False,
            "phone_verified": True,
            "prior_completed": 0,
            "prior_failed": 0,
            "address_flags": 0,
            "night_order": False,
        }
    ]


def test_a_slow_scorer_falls_back_within_the_timeout(
    server: _Server, caplog: pytest.LogCaptureFixture
) -> None:
    server.reply = (200, json.dumps(GOOD).encode(), 2.0)
    started = time.monotonic()
    with caplog.at_level(logging.WARNING):
        result = risk.score(FEATURES)
    assert time.monotonic() - started < 1.5
    assert result == risk.FALLBACK
    assert result.level is RiskLevel.MEDIUM and result.fallback is True
    assert "treating the order as medium risk" in caplog.text


@pytest.mark.parametrize(
    ("status", "body"),
    [
        (503, b'{"detail": "model_not_loaded"}'),
        (500, b"Internal Server Error"),
        (200, b"not json"),
        (200, b"[1, 2]"),
    ],
)
def test_errors_fall_back_to_medium(server: _Server, status: int, body: bytes) -> None:
    server.reply = (status, body, 0.0)
    assert risk.score(FEATURES) == risk.FALLBACK


@pytest.mark.parametrize(
    "change",
    [
        {"level": "extreme"},
        {"score": 1.5},
        {"score": "high"},
        {"reasons": None},
        {"level": None},
    ],
)
def test_odd_answers_fall_back_to_medium(
    server: _Server, change: dict[str, Any], caplog: pytest.LogCaptureFixture
) -> None:
    server.reply = (200, json.dumps({**GOOD, **change}).encode(), 0.0)
    with caplog.at_level(logging.WARNING):
        assert risk.score(FEATURES) == risk.FALLBACK
    assert "not understood" in caplog.text


def test_missing_fields_fall_back(server: _Server) -> None:
    server.reply = (200, json.dumps({"level": "low"}).encode(), 0.0)
    assert risk.score(FEATURES) == risk.FALLBACK


def test_unreachable_service_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ML_SERVICE_URL", "http://127.0.0.1:9")  # discard port: nothing listens
    get_settings.cache_clear()
    try:
        assert risk.score(FEATURES) == risk.FALLBACK
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()


def test_no_url_configured_never_touches_the_network() -> None:
    assert get_settings().ml_service_url == ""  # set by tests/conftest.py
    with pytest.raises(ml.MlUnavailable, match="not set"):
        ml.post_json("/v1/cod-risk", {}, timeout_ms=100)
    assert risk.score(FEATURES) == risk.FALLBACK


@pytest.mark.parametrize(
    ("utc", "night"),
    [
        # Kathmandu is UTC+5:45.
        (datetime(2026, 12, 9, 16, 14, tzinfo=UTC), False),  # 21:59
        (datetime(2026, 12, 9, 16, 15, tzinfo=UTC), True),  # 22:00
        (datetime(2026, 12, 9, 0, 14, tzinfo=UTC), True),  # 05:59
        (datetime(2026, 12, 9, 0, 15, tzinfo=UTC), False),  # 06:00
    ],
)
def test_night_is_kathmandu_time(utc: datetime, night: bool) -> None:
    assert risk.is_night(utc) is night


def test_get_json_reads_an_answer_and_reports_failures(server: _Server) -> None:
    server.reply = (200, b'{"models": []}', 0.0)
    assert ml.get_json("/v1/models", timeout_ms=300) == {"models": []}
    assert server.received[-1] == {"get": "/v1/models"}
    server.reply = (200, b"[1, 2]", 0.0)
    with pytest.raises(ml.MlUnavailable, match="unexpected response"):
        ml.get_json("/v1/models", timeout_ms=300)
    server.reply = (200, b"{}", 0.5)
    with pytest.raises(ml.MlUnavailable):
        ml.get_json("/v1/models", timeout_ms=100)
