"""The SMTP adapter (M13): off by default; with smtp on, one message per call; failures logged."""

import smtplib
from email.message import EmailMessage
from typing import Any, ClassVar

import pytest

from app.core import email
from app.core.config import Settings


class FakeSMTP:
    sent: ClassVar[list[EmailMessage]] = []
    fail = False

    def __init__(self, host: str, port: int, timeout: float) -> None:
        self.where = (host, port, timeout)

    def __enter__(self) -> "FakeSMTP":
        if FakeSMTP.fail:
            raise ConnectionRefusedError("mailpit down")
        return self

    def __exit__(self, *_: Any) -> None:
        return None

    def send_message(self, message: EmailMessage) -> None:
        FakeSMTP.sent.append(message)


@pytest.fixture
def smtp(monkeypatch: pytest.MonkeyPatch) -> type[FakeSMTP]:
    FakeSMTP.sent, FakeSMTP.fail = [], False
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    return FakeSMTP


def use(monkeypatch: pytest.MonkeyPatch, **values: Any) -> None:
    monkeypatch.setattr(email, "get_settings", lambda: Settings(**values))


def test_off_by_default(monkeypatch: pytest.MonkeyPatch, smtp: type[FakeSMTP]) -> None:
    use(monkeypatch)
    assert email.send_email("a@example.com", "Hi", "Body") is False
    assert smtp.sent == []


def test_sends_through_smtp(monkeypatch: pytest.MonkeyPatch, smtp: type[FakeSMTP]) -> None:
    use(monkeypatch, email_sender="smtp", smtp_host="mailpit", smtp_port=1025)
    assert email.send_email("a@example.com", "Hi", "Body") is True
    message = smtp.sent[0]
    assert (message["To"], message["Subject"]) == ("a@example.com", "Hi")
    assert "no-reply@cartmandu.test" in message["From"]
    assert email.send_email("", "Hi", "Body") is False  # phone-only accounts


def test_a_failed_send_is_logged_not_raised(
    monkeypatch: pytest.MonkeyPatch, smtp: type[FakeSMTP], caplog: pytest.LogCaptureFixture
) -> None:
    use(monkeypatch, email_sender="smtp")
    smtp.fail = True
    assert email.send_email("a@example.com", "Hi", "Body") is False
    assert "could not be sent" in caplog.text
