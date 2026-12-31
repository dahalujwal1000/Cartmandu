"""How a message goes to Firebase: the signed key, what is sent, and what each answer means."""

import json
from collections.abc import Iterator
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core import push
from app.core.config import get_settings

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PEM = KEY.private_bytes(
    serialization.Encoding.PEM,
    serialization.PrivateFormat.PKCS8,
    serialization.NoEncryption(),
).decode()
ACCOUNT = {
    "type": "service_account",
    "project_id": "cartmandu-test",
    "client_email": "push@cartmandu-test.iam.gserviceaccount.com",
    "private_key": PEM,
}
SEND = "https://fcm.googleapis.com/v1/projects/cartmandu-test/messages:send"
DATA = {"kind": "buyer.order_shipped", "number": "CM-1", "order_id": "o-1"}
TOKEN = (200, {"access_token": "a-token", "expires_in": 3599})
GONE = (404, {"error": {"status": "NOT_FOUND", "details": [{"errorCode": "UNREGISTERED"}]}})


class Google:
    """Answers in the given order and keeps what it was asked."""

    def __init__(self, *answers: tuple[int, dict[str, Any]] | Exception) -> None:
        self.answers = list(answers)
        self.asked: list[tuple[str, dict[str, str], bytes]] = []

    def __call__(self, url: str, headers: dict[str, str], body: bytes) -> tuple[int, Any]:
        self.asked.append((url, headers, body))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


@pytest.fixture(autouse=True)
def _key(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT", json.dumps(ACCOUNT))
    monkeypatch.setattr(push, "pause", lambda _seconds: None)
    get_settings.cache_clear()
    push.forget_access()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()
    push.forget_access()


def send(google: Google, monkeypatch: pytest.MonkeyPatch, phones: list[str]) -> list[str]:
    """Which phones turned out to be gone."""
    monkeypatch.setattr(push, "post_json", google)
    gone: list[str] = []
    push.send_now(phones, DATA, gone.append)
    return gone


def test_sends_only_data_and_asks_android_to_show_it_soon(monkeypatch: pytest.MonkeyPatch) -> None:
    google = Google(TOKEN, (200, {"name": "projects/cartmandu-test/messages/1"}))

    assert send(google, monkeypatch, ["phone-1"]) == []

    url, headers, body = google.asked[1]
    assert url == SEND
    assert headers["Authorization"] == "Bearer a-token"
    assert json.loads(body) == {
        "message": {
            "fid": "phone-1",
            "data": DATA,
            "android": {"priority": "HIGH", "ttl": "86400s"},
        }
    }


def test_signs_with_the_key_of_the_service_account(monkeypatch: pytest.MonkeyPatch) -> None:
    google = Google(TOKEN, (200, {}))

    send(google, monkeypatch, ["phone-1"])

    url, _, body = google.asked[0]
    assert url == "https://oauth2.googleapis.com/token"
    assertion = body.decode().split("assertion=")[1]
    claims = jwt.decode(assertion, KEY.public_key(), algorithms=["RS256"], audience=url)
    assert claims["iss"] == ACCOUNT["client_email"]
    assert claims["scope"] == "https://www.googleapis.com/auth/firebase.messaging"
    assert claims["exp"] - claims["iat"] == 3600


def test_one_access_token_serves_several_messages(monkeypatch: pytest.MonkeyPatch) -> None:
    google = Google(TOKEN, (200, {}), (200, {}), (200, {}))

    send(google, monkeypatch, ["phone-1", "phone-2"])
    send(google, monkeypatch, ["phone-3"])

    assert [url for url, _, _ in google.asked].count(SEND) == 3


def test_a_phone_without_the_app_is_reported_and_the_next_one_still_hears(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    google = Google(TOKEN, GONE, (200, {}))

    assert send(google, monkeypatch, ["old", "new"]) == ["old"]
    assert len(google.asked) == 3


def test_a_wrong_message_does_not_cost_the_phone(monkeypatch: pytest.MonkeyPatch) -> None:
    google = Google(TOKEN, (400, {"error": {"status": "INVALID_ARGUMENT"}}))

    assert send(google, monkeypatch, ["phone-1"]) == []
    assert len(google.asked) == 2


def test_tries_again_when_firebase_is_busy_or_away(monkeypatch: pytest.MonkeyPatch) -> None:
    google = Google(TOKEN, (503, {}), OSError("no route"), (200, {}))

    assert send(google, monkeypatch, ["phone-1"]) == []
    assert google.answers == []


def test_gives_up_after_a_few_tries(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    google = Google(TOKEN, *[(503, {})] * 10)

    assert send(google, monkeypatch, ["phone-1"]) == []

    assert len(google.asked) == 1 + push.TRIES
    # Which phone, and what for, is nobody's business in a log.
    assert "phone-1" not in caplog.text and "CM-1" not in caplog.text


def test_asks_for_a_new_token_when_the_old_one_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    google = Google(TOKEN, (401, {}), TOKEN, (200, {}))

    assert send(google, monkeypatch, ["phone-1"]) == []
    assert google.answers == []


def test_off_without_a_key(monkeypatch: pytest.MonkeyPatch) -> None:
    assert push.enabled()
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT", "")
    get_settings.cache_clear()
    assert not push.enabled()
    push.check_key()


@pytest.mark.parametrize("value", ["not json", "[]", json.dumps({**ACCOUNT, "private_key": "no"})])
def test_a_broken_key_stops_the_start_without_showing_it(
    value: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT", value)
    get_settings.cache_clear()

    with pytest.raises(RuntimeError, match="FIREBASE_SERVICE_ACCOUNT") as stopped:
        push.check_key()

    assert value not in str(stopped.value)
    assert stopped.value.__cause__ is None
