"""Messages to phones with the Android app, through Google's free Firebase service (ADR 0051).

A message says what happened and to which order, and the app words it in the buyer's language.
It never holds a name, an address, a price or a delivery code, because it goes through Google.
Sending runs beside the request: a slow or absent Firebase never holds up an order. Without
`FIREBASE_SERVICE_ACCOUNT` nothing is sent; the message is in the in-app list either way.
"""

import json
import logging
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from typing import Any
from urllib import error, parse, request

import jwt
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings

log = logging.getLogger("app.push")
SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 - an address, not a secret
SEND_URL = "https://fcm.googleapis.com/v1/projects/{project}/messages:send"
TIMEOUT_SECONDS = 10
TRIES = 3
FIRST_PAUSE_SECONDS = 2.0
HOUR = 3600
RENEW_BEFORE_SECONDS = 300
# News about an order is old after a day; a phone that was off longer finds it in the app's list.
KEEP = "86400s"

pause = time.sleep  # tests don't wait
_threads = ThreadPoolExecutor(max_workers=2, thread_name_prefix="push")


class ServiceAccount(BaseModel):
    """The parts used from the key file that Firebase gives for a server."""

    project_id: str
    client_email: str
    private_key: str


class PushUnavailable(Exception):  # noqa: N818 - reads as a condition, like TimeoutError
    """Google could not be reached, or did not take the key."""


def enabled() -> bool:
    return bool(get_settings().firebase_service_account.strip())


def check_key() -> None:
    """At the start: a key that cannot work is said at once, and never shown."""
    if not enabled():
        return
    problem = None
    try:
        _assertion(_account())
    except (ValidationError, ValueError, TypeError, jwt.PyJWTError) as exc:
        problem = type(exc).__name__  # the error itself can quote the key
    if problem:
        raise RuntimeError(
            "FIREBASE_SERVICE_ACCOUNT must hold the whole JSON key file of a service account "
            f"({problem}). Leave it empty to send no messages to phones."
        )


def _account() -> ServiceAccount:
    return ServiceAccount.model_validate_json(get_settings().firebase_service_account)


def _assertion(account: ServiceAccount) -> str:
    now = int(time.time())
    claims = {
        "iss": account.client_email,
        "scope": SCOPE,
        "aud": TOKEN_URL,
        "iat": now,
        "exp": now + HOUR,
    }
    return jwt.encode(claims, account.private_key, algorithm="RS256")


def post(url: str, headers: dict[str, str], body: bytes) -> tuple[int, Any]:
    """The status and the JSON of the answer. Raises OSError when there is none."""
    req = request.Request(url, data=body, headers=headers)  # noqa: S310 - the URLs above only
    try:
        with request.urlopen(req, timeout=TIMEOUT_SECONDS) as answer:  # noqa: S310
            status, raw = answer.status, answer.read()
    except error.HTTPError as exc:
        status, raw = exc.code, exc.read()
    try:
        return status, json.loads(raw or b"{}")
    except ValueError:
        return status, {}


class _Access:
    """The access token for Firebase, good for an hour and shared by the threads."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._token = ""
        self._until = 0.0

    def get(self) -> str:
        with self._lock:
            if time.monotonic() < self._until:
                return self._token
            form = {
                "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                "assertion": _assertion(_account()),
            }
            status, answer = post(
                TOKEN_URL,
                {"Content-Type": "application/x-www-form-urlencoded"},
                parse.urlencode(form).encode(),
            )
            if status != 200 or not isinstance(answer, dict) or "access_token" not in answer:
                raise PushUnavailable(f"Google gave no access token: HTTP {status}")
            self._token = str(answer["access_token"])
            life = int(answer.get("expires_in", HOUR))
            self._until = time.monotonic() + life - RENEW_BEFORE_SECONDS
            return self._token

    def forget(self) -> None:
        with self._lock:
            self._until = 0.0


@lru_cache
def _access() -> _Access:
    return _Access()


def forget_access() -> None:
    _access().forget()


def send_later(phones: list[str], data: dict[str, str], gone: Callable[[str], None]) -> None:
    """Send beside the request. `gone` hears of each phone that no longer has the app."""
    if phones:
        _threads.submit(send_now, phones, data, gone)


def send_now(phones: list[str], data: dict[str, str], gone: Callable[[str], None]) -> None:
    for phone in phones:
        try:
            _send(phone, data, gone)
        except Exception:  # one phone must not cost the others their message
            log.exception("a message to a phone could not be sent")


def _send(phone: str, data: dict[str, str], gone: Callable[[str], None]) -> None:
    message = {
        "fid": phone,
        "data": data,
        "android": {"priority": "HIGH", "ttl": KEEP},
    }
    body = json.dumps({"message": message}).encode()
    url = SEND_URL.format(project=_account().project_id)
    reason = ""
    for attempt in range(TRIES):
        if attempt:
            pause(FIRST_PAUSE_SECONDS * 2 ** (attempt - 1))
        try:
            headers = {
                "Authorization": f"Bearer {_access().get()}",
                "Content-Type": "application/json",
            }
            status, answer = post(url, headers, body)
        except (OSError, PushUnavailable) as exc:
            reason = type(exc).__name__
            continue
        if status == 200:
            return
        if status == 404 and _error_code(answer) == "UNREGISTERED":
            gone(phone)
            return
        reason = f"HTTP {status} {_error_code(answer)}"
        if status == 401:
            forget_access()
        elif status != 429 and status < 500:
            break  # asking again would get the same answer
    log.warning("a message to a phone was not sent: %s", reason)


def _error_code(answer: Any) -> str:
    problem = answer.get("error") if isinstance(answer, dict) else None
    if not isinstance(problem, dict):
        return ""
    for detail in problem.get("details") or []:
        if isinstance(detail, dict) and "errorCode" in detail:
            return str(detail["errorCode"])
    return str(problem.get("status", ""))
