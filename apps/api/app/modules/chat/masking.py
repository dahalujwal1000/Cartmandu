"""Hide contact details and links in chat messages (Nepal roadmap N14, ADR 0036).

Buyers and sellers talk inside Cartmandu so that payment stays in escrow: a phone number, an
email address or a link is replaced before the message is stored, so neither side ever sees it.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass

PHONE = "[phone hidden]"
EMAIL = "[email hidden]"
LINK = "[link hidden]"

_DIGIT = "[0-9\u0966-\u096f]"  # ASCII and Devanagari digits
# Seven or more digits, allowing spaces, dashes, dots or brackets between them and a leading +:
# Nepali mobiles (98XXXXXXXX, +977 98...), landlines (01-4412345) and Devanagari digits.
_PHONE_RE = re.compile(rf"\+?(?:{_DIGIT}[\s\-.()]{{0,2}}){{6,}}{_DIGIT}")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")  # a date is not a phone number
_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_TLDS = "com|net|org|np|info|io|co|me|biz|xyz|app|shop|store|online|site|link|ly"
_LINK_RE = re.compile(
    rf"(?:https?://|www\.)[^\s,;)\]]+"
    rf"|\b[\w-]+(?:\.[\w-]+)*\.(?:{_TLDS})(?:\.[a-z]{{2}})?\b(?:/[^\s,;)\]]*)?",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Masked:
    text: str
    masked: bool


def mask(text: str) -> Masked:
    """The message with contact details and links replaced, and whether anything was."""
    hits = 0

    def phone(m: re.Match[str]) -> str:
        nonlocal hits
        if _DATE_RE.match(m.group(0).strip()):
            return m.group(0)
        hits += 1
        return PHONE

    def replace(token: str) -> Callable[[re.Match[str]], str]:
        def sub(_: re.Match[str]) -> str:
            nonlocal hits
            hits += 1
            return token

        return sub

    out = _EMAIL_RE.sub(replace(EMAIL), text)  # before links: an email contains a domain
    out = _LINK_RE.sub(replace(LINK), out)
    out = _PHONE_RE.sub(phone, out)
    return Masked(out, hits > 0)
