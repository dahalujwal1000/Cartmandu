"""Time-based one-time passwords, RFC 6238 (TOTP over RFC 4226 HOTP), on the standard library.

Authenticator apps (Google Authenticator, Aegis, 1Password) use SHA-1, 6 digits and 30-second
steps, which are the defaults here. Other digests and lengths exist for the RFC test vectors.
"""

import base64
import hmac
import secrets
import struct
from urllib.parse import quote, urlencode

STEP_SECONDS = 30
DIGITS = 6
WINDOW = 1  # also accept the step before and after, for clock drift


def new_secret() -> str:
    """160 random bits, base32 without padding, as authenticator apps expect."""
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret_b32: str) -> bytes:
    padded = secret_b32.upper() + "=" * (-len(secret_b32) % 8)
    return base64.b32decode(padded)


def hotp(key: bytes, counter: int, *, digits: int = DIGITS, digest: str = "sha1") -> str:
    mac = hmac.new(key, struct.pack(">Q", counter), digest).digest()
    offset = mac[-1] & 0x0F
    code = struct.unpack(">I", mac[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code % 10**digits).zfill(digits)


def totp(key: bytes, unix_time: float, *, digits: int = DIGITS, digest: str = "sha1") -> str:
    return hotp(key, int(unix_time // STEP_SECONDS), digits=digits, digest=digest)


def verify(secret_b32: str, code: str, unix_time: float, *, last_step: int | None) -> int | None:
    """The time step the code belongs to, or None. A step at or before `last_step` was used
    already, so a code cannot be replayed within its 90-second life."""
    code = code.strip().replace(" ", "")
    if len(code) != DIGITS or not code.isdigit():
        return None
    key = _key(secret_b32)
    now_step = int(unix_time // STEP_SECONDS)
    for step in range(now_step - WINDOW, now_step + WINDOW + 1):
        if last_step is not None and step <= last_step:
            continue
        if hmac.compare_digest(hotp(key, step), code):
            return step
    return None


def otpauth_uri(secret_b32: str, account: str, issuer: str = "Cartmandu") -> str:
    """The link an authenticator app opens (or turns into a QR code) to add the account."""
    label = quote(f"{issuer}:{account}")
    query = urlencode(
        {
            "secret": secret_b32,
            "issuer": issuer,
            "algorithm": "SHA1",
            "digits": DIGITS,
            "period": STEP_SECONDS,
        }
    )
    return f"otpauth://totp/{label}?{query}"
