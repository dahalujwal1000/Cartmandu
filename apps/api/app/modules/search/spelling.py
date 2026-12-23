"""One spelling for Nepali words that sound alike, so that a search finds "टोपी" for "टोपि".

Nepali has long and short i and u, three s and two ways to write most nasals, and in speech they
are the same. Both sides of a comparison are folded: what was typed by `fold`, and what a product
says by PostgreSQL, once, when it is saved (`Product.spelled_name`). Latin letters are left alone.
A new rule here needs a migration that writes those columns again.
"""

import re

# Long to short vowels, श and ष to स, व to ब, ँ to ं. The two invisible joiners at the end have
# no counterpart and go.
LETTERS = ("ीूईऊशषवँ\u200c\u200d", "िुइउससबं")
_NASAL = "[ङञणनम]्"
# In this order. Patterns that Python and PostgreSQL read alike.
STEPS: tuple[tuple[str, str], ...] = (
    (f"(?:ं|{_NASAL})ग", "ङ"),  # सामसुंग, सामसुङ्ग: सामसुङ
    (_NASAL, "ं"),  # कम्बल: कंबल
    (r"([ऀ-ॿ])्\1", r"\1"),  # जुत्ता: जुता
)

_CHANGED = {ord(a): b for a, b in zip(*LETTERS, strict=False)}
_GONE = {ord(a): None for a in LETTERS[0][len(LETTERS[1]) :]}


def fold(text: str) -> str:
    text = text.translate({**_CHANGED, **_GONE})
    for pattern, replacement in STEPS:
        text = re.sub(pattern, replacement, text)
    return text


def fold_sql(expression: str) -> str:
    """The same in SQL, for a generated column."""
    folded = f"translate({expression}, '{LETTERS[0]}', '{LETTERS[1]}')"
    for pattern, replacement in STEPS:
        folded = f"regexp_replace({folded}, '{pattern}', '{replacement}', 'g')"
    return folded
