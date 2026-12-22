"""Delivery codes: how they are made, stored as a hash and brought to the buyer (AGENTS.md 8.4).

A code that is sent is random. Where no SMS is sent, the buyer opens the code on the order page
(ADR 0039): it is worked out again from the server's secret each time, so it never has to be
kept in a readable form.
"""

import hashlib
import hmac
import logging
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError
from app.modules.auth.totp import hotp
from app.modules.delivery import repository
from app.modules.delivery.models import TaskStatus

log = logging.getLogger("app.delivery")


class DeliveryCodeNotReadyError(ConflictError):
    code = "delivery_code_not_ready"
    title = "There is no code to show yet. It is here while the rider is with you."


def _keyed(message: str) -> bytes:
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, message.encode(), hashlib.sha256).digest()


def new_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def code_hash(task_id: uuid.UUID, code: str) -> str:
    """HMAC with a server secret: a leaked table alone cannot be brute-forced offline."""
    return _keyed(f"delivery-otp:{task_id}:{code}").hex()


# --- Sending the code ------------------------------------------------------------------------


class OtpSender(Protocol):
    def send(self, *, phone: str, order_number: str, code: str) -> None: ...


class ConsoleOtpSender:
    """Development stand-in for SMS (AGENTS.md 8.4): writes the code to the API log.

    The code itself is logged only in development and test; elsewhere just the fact it was sent.
    """

    def send(self, *, phone: str, order_number: str, code: str) -> None:
        if get_settings().app_env in ("development", "test"):
            log.info("delivery code for order %s to %s: %s", order_number, phone, code)
        else:  # pragma: no cover - the hosted demo shows the code on the order page
            log.info("delivery code sent for order %s", order_number)


class OrderPageOtpSender:
    """Sends nothing: the buyer opens the code on the order page (ADR 0039)."""

    def send(self, *, phone: str, order_number: str, code: str) -> None:
        log.info("delivery code for order %s is on the buyer's order page", order_number)


def on_order_page() -> bool:
    return get_settings().otp_sender == "order_page"


def sender() -> OtpSender:
    return OrderPageOtpSender() if on_order_page() else ConsoleOtpSender()


# --- Opening the code on the order page (ADR 0039) ---------------------------------------------


@dataclass(frozen=True)
class OpenedCode:
    code: str
    expires_at: datetime


def _page_code(task_id: uuid.UUID, reissue: int) -> str:
    """Made the way an authenticator app makes its codes (RFC 4226), counting the rider's new
    codes: the same digits after a reload or on a second phone, others once a new code is asked."""
    return hotp(_keyed(f"delivery-page-code:{task_id}"), reissue, digest="sha256")


def open_code(session: Session, order_id: uuid.UUID) -> OpenedCode:
    """The code for the rider at the door. The caller has checked whose order it is.

    Only the stored hash changes: opening the code gives nobody more time, tries or new codes.
    """
    task = repository.lock_latest_task(session, order_id) if on_order_page() else None
    at_door = task is not None and task.status is TaskStatus.ARRIVED
    otp = repository.lock_otp(session, task.id) if task and at_door else None
    if task is None or otp is None or otp.expires_at <= datetime.now(UTC):
        raise DeliveryCodeNotReadyError()
    code = _page_code(task.id, otp.reissue_count)
    otp.code_hash = code_hash(task.id, code)
    session.commit()
    return OpenedCode(code, otp.expires_at)
