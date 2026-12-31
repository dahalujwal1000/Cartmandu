"""Real emails through Resend (ADR 0055): only with a key, only to addresses that can exist."""

import json
import logging
from typing import Any

import pytest

from app.core import email
from app.core.config import Settings
from app.modules.auth import service as auth_service
from app.modules.notifications import service as notifications
from app.modules.notifications.models import Channel

KEY = "re_test_not_a_real_key"
FROM = "Cartmandu <no-reply@shop.example.np>"
LINK = "https://shop.example.np/reset-password#token=secret-token"


class FakeResend:
    """Stands in for api.resend.com; keeps what was asked of it."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, str], dict[str, Any]]] = []
        self.answer: tuple[int, Any] = (200, {"id": "1"})
        self.down = False

    def __call__(self, url: str, headers: dict[str, str], body: bytes) -> tuple[int, Any]:
        if self.down:
            raise ConnectionRefusedError("no way through")
        self.calls.append((url, headers, json.loads(body)))
        return self.answer


@pytest.fixture
def resend(monkeypatch: pytest.MonkeyPatch) -> FakeResend:
    fake = FakeResend()
    settings = Settings(
        app_env="development", email_sender="resend", resend_api_key=KEY, email_from=FROM
    )
    for module in (email, auth_service, notifications):
        monkeypatch.setattr(module, "get_settings", lambda: settings)
    monkeypatch.setattr(email, "post_json", fake)
    return fake


def test_sends_one_email_with_the_key_and_the_sender(resend: FakeResend) -> None:
    assert email.send_email("sita@gmail.com", "Hi", "Body") is True

    url, headers, body = resend.calls[0]
    assert url == "https://api.resend.com/emails"
    assert headers["Authorization"] == f"Bearer {KEY}"
    assert headers["User-Agent"]  # Resend refuses requests without one
    assert body == {"from": FROM, "to": ["sita@gmail.com"], "subject": "Hi", "text": "Body"}


@pytest.mark.parametrize(
    "address",
    [
        "buyer@example.com",
        "x@mail.example.org",
        "x@EXAMPLE.net",
        "x@cartmandu.test",
        "x@shop.invalid",
        "x@localhost",
        "",
        "9841000001",
    ],
)
def test_sample_addresses_never_reach_resend(resend: FakeResend, address: str) -> None:
    assert email.send_email(address, "Hi", "Body") is False
    assert resend.calls == []


@pytest.mark.parametrize("problem", ["refused", "down"])
def test_a_failed_send_is_logged_without_address_key_or_text(
    resend: FakeResend, caplog: pytest.LogCaptureFixture, problem: str
) -> None:
    resend.down = problem == "down"
    resend.answer = (403, {"name": "validation_error", "message": "not to sita@gmail.com"})

    assert email.send_email("sita@gmail.com", "Hi", LINK) is False

    assert "could not be sent" in caplog.text
    for private in ("sita@gmail.com", KEY, "secret-token"):
        assert private not in caplog.text


def test_the_reset_link_is_sent_in_both_languages_and_not_logged(
    resend: FakeResend, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)

    auth_service.sms.send_reset_link(email="sita@gmail.com", link=LINK)

    body = resend.calls[0][2]
    assert body["text"].count(LINK) == 2
    assert "30 minutes" in body["text"]
    assert "३० मिनेट" in body["text"]
    assert "secret-token" not in caplog.text
    assert "sita@gmail.com" not in caplog.text


def test_order_news_is_not_emailed(resend: FakeResend) -> None:
    notifications.sender.send(
        "buyer.order_shipped", "order CM-1", Channel.EMAIL_STUB, "sita@gmail.com"
    )

    assert resend.calls == []


@pytest.mark.parametrize(
    ("missing", "values"),
    [
        ("RESEND_API_KEY", {"email_from": FROM}),
        ("EMAIL_FROM", {"resend_api_key": KEY}),
        ("EMAIL_FROM", {"resend_api_key": KEY, "email_from": "Cartmandu"}),
        ("RESEND_API_KEY", {"resend_api_key": "wrong-secret", "email_from": FROM}),
    ],
)
def test_an_incomplete_setup_stops_the_start_without_showing_the_key(
    monkeypatch: pytest.MonkeyPatch, missing: str, values: dict[str, str]
) -> None:
    monkeypatch.setattr(email, "get_settings", lambda: Settings(email_sender="resend", **values))

    with pytest.raises(RuntimeError, match=missing) as stopped:
        email.check_setup()

    assert KEY not in str(stopped.value)
    assert "wrong-secret" not in str(stopped.value)


@pytest.mark.parametrize("sender", ["log", "smtp"])
def test_nothing_is_needed_without_resend(monkeypatch: pytest.MonkeyPatch, sender: str) -> None:
    monkeypatch.setattr(email, "get_settings", lambda: Settings(email_sender=sender))
    email.check_setup()
    assert email.real() is False
