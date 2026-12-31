"""Email on the standard library (ADR 0031, ADR 0055).

`EMAIL_SENDER` says where messages go:
- `log` (the default): nowhere; only the log says that a message would go out.
- `smtp`: to `SMTP_HOST`; in development that is Mailpit, which keeps every message in its web
  inbox (http://localhost:8025) and delivers none, so synthetic accounts never reach a mailbox.
- `resend`: to real mailboxes, over HTTPS. Only the link for a new password goes this way.

A failed send is logged and never breaks the request that caused it.
"""

import json
import logging
import smtplib
from email.message import EmailMessage
from email.utils import parseaddr

from app.core.config import get_settings
from app.core.outgoing import post_json

log = logging.getLogger("app.email")
TIMEOUT_SECONDS = 5
RESEND_URL = "https://api.resend.com/emails"
RESEND_KEY_START = "re_"
USER_AGENT = "shop-api/1.0"  # Resend refuses requests without one
# Reserved names (RFC 2606, RFC 6761): no mailbox can exist there, and the sample accounts use
# them. Bounces would harm the sender's reputation.
RESERVED_DOMAINS = ("example.com", "example.net", "example.org")
RESERVED_ENDINGS = ("test", "example", "invalid", "localhost", "local")


def real() -> bool:
    """Whether messages reach real mailboxes."""
    return get_settings().email_sender == "resend"


def check_setup() -> None:
    """At the start: a setup that cannot send is said at once, and the key is never shown."""
    if not real():
        return
    settings = get_settings()
    if not settings.resend_api_key.strip().startswith(RESEND_KEY_START):
        raise RuntimeError(
            "EMAIL_SENDER=resend needs RESEND_API_KEY, an API key from resend.com that starts "
            f"with {RESEND_KEY_START}. Set EMAIL_SENDER=log to send no emails."
        )
    if "@" not in parseaddr(settings.email_from)[1]:
        raise RuntimeError(
            "EMAIL_SENDER=resend needs EMAIL_FROM, a sender on a domain that is verified in "
            "Resend, such as: Cartmandu <no-reply@your-domain>."
        )


def send_email(to: str, subject: str, body: str) -> bool:
    """True if handed to the mail service. Without one configured, does nothing."""
    settings = get_settings()
    if settings.email_sender == "log" or "@" not in to:
        return False
    if settings.email_sender == "resend":
        return _can_exist(to) and _send_by_resend(to, subject, body)
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=TIMEOUT_SECONDS) as smtp:
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        log.exception("email %r could not be sent", subject)
        return False
    return True


def _can_exist(address: str) -> bool:
    domain = address.rpartition("@")[2].lower().rstrip(".")
    return domain.rpartition(".")[2] not in RESERVED_ENDINGS and not any(
        domain == name or domain.endswith(f".{name}") for name in RESERVED_DOMAINS
    )


def _send_by_resend(to: str, subject: str, body: str) -> bool:
    settings = get_settings()
    headers = {
        "Authorization": f"Bearer {settings.resend_api_key.strip()}",
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
    }
    message = {"from": settings.email_from, "to": [to], "subject": subject, "text": body}
    try:
        status, answer = post_json(RESEND_URL, headers, json.dumps(message).encode())
    except OSError as exc:
        log.error("email %r could not be sent: %s", subject, type(exc).__name__)
        return False
    if status >= 300:
        # The name of the error only: its text can quote the address.
        name = answer.get("name") if isinstance(answer, dict) else None
        log.error("email %r could not be sent: Resend said %s %s", subject, status, name)
        return False
    return True
