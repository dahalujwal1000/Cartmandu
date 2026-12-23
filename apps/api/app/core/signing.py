"""Keyed hashes with the server's secret: whoever only sees the hash can neither guess what is
behind it nor make one of their own."""

import hashlib
import hmac

from app.core.config import get_settings


def keyed(message: str) -> bytes:
    """Start the message with what it is for ("delivery-otp:…"), so that a hash made for one
    purpose never fits another."""
    return hmac.new(get_settings().jwt_secret.encode(), message.encode(), hashlib.sha256).digest()
