"""Email on the standard library (M13, ADR 0031).

`EMAIL_SENDER=log` (the default) only logs that a message would go out. `EMAIL_SENDER=smtp`
hands it to `SMTP_HOST`; in development that is Mailpit, which keeps every message in its web
inbox (http://localhost:8025) and delivers none, so synthetic accounts never reach a real
mailbox. A failed send is logged and never breaks the request that caused it.
"""

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings

log = logging.getLogger("app.email")
TIMEOUT_SECONDS = 5


def send_email(to: str, subject: str, body: str) -> bool:
    """True if handed to the SMTP server. Without one configured, does nothing."""
    settings = get_settings()
    if settings.email_sender != "smtp" or not to or "@" not in to:
        return False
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
