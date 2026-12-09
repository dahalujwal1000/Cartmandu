"""Which new passwords are too easy to guess (ADR 0021).

Follows NIST SP 800-63B section 5.1.1.2: at least 8 characters (the schemas), and refuse values
that are commonly used, repetitive or sequential, or built from the service's or the user's own
name. No rules about mixing character types: they make passwords harder to remember, not to guess.
"""

import re
from itertools import pairwise

# Among the most common passwords in public breach lists, plus words anyone would try against
# this shop. Compared without case and with trailing digits and punctuation removed, so
# "Password123!" and "cartmandu2026" are refused too.
COMMON = frozenset(
    {
        "password",
        "passw0rd",
        "p@ssword",
        "p@ssw0rd",
        "qwerty",
        "qwertyuiop",
        "asdfghjkl",
        "zxcvbnm",
        "iloveyou",
        "letmein",
        "welcome",
        "admin",
        "administrator",
        "login",
        "monkey",
        "dragon",
        "master",
        "sunshine",
        "princess",
        "football",
        "baseball",
        "superman",
        "batman",
        "trustno1",
        "whatever",
        "freedom",
        "shadow",
        "michael",
        "jennifer",
        "computer",
        "internet",
        "starwars",
        "secret",
        "changeme",
        "default",
        "abc",
        "abcd",
        "test",
        "guest",
        "user",
        "hello",
        "love",
        "god",
        "pass",
        "nepal",
        "kathmandu",
        "pokhara",
        "lalitpur",
        "bhaktapur",
        "namaste",
        "sathi",
        "cartmandu",
        "trustedcommerce",
        "commerce",
        "shop",
        "shopping",
        "buyer",
        "seller",
        "rider",
        "esewa",
        "khalti",
        "daraz",
    }
)
KEYBOARD_ROWS = ("qwertyuiop", "asdfghjklzxcvbnm", "1234567890", "0987654321")
TRAILING = re.compile(r"[\d\W_]+$")


def _sequential(text: str) -> bool:
    """abcdefgh, 12345678, 87654321, qwertyui: each character one step from the last."""
    if len(text) < 6:
        return False
    steps = {ord(b) - ord(a) for a, b in pairwise(text)}
    if steps in ({1}, {-1}):
        return True
    return any(text in row or text in row[::-1] for row in KEYBOARD_ROWS)


def weakness(password: str, *, email: str | None = None, name: str | None = None) -> str | None:
    """Why the password is too weak, or None. The reason is for logs and tests; the user sees
    one message."""
    lowered = password.lower()
    if len(set(lowered)) <= 2:
        return "repetitive"  # aaaaaaaa, abababab
    if _sequential(lowered):
        return "sequential"
    stem = TRAILING.sub("", lowered)
    if lowered in COMMON or stem in COMMON or (lowered.isdigit() and len(set(lowered)) <= 4):
        return "common"
    personal = []
    if email:
        personal.append(email.split("@")[0].lower())
    if name:
        personal.extend(part.lower() for part in name.split())
    if any(len(p) >= 4 and (p in lowered or lowered in p) for p in personal):
        return "personal"
    return None
