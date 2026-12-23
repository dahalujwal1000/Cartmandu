"""How the words of a search are matched with products (ADR 0004): conditions and scores in SQL."""

import re
from collections.abc import Sequence
from typing import Literal

from sqlalchemy import ColumnElement, case, func, or_

from app.modules.catalog.models import Product

# How a search matched: every word, some words, or only words that look alike.
SearchMatch = Literal["all", "any", "similar"]

# Fuzzy matching (pg_trgm word_similarity) catches typos such as "jutaa".
FUZZY_THRESHOLD = 0.65  # keeps "jutaa" -> "juta" (0.67), drops "topi" -> "top" (0.6)
# A Nepali letter often takes two characters, so other words look more alike: "ब्याग" (bag) and
# "ब्याडमिन्टन" (0.67).
NEPALI_THRESHOLD = 0.75
# Only for a search that found nothing: "snekers" -> "sneakers" (0.55). Not for four letters.
SIMILAR_THRESHOLD = 0.5
SIMILAR_MIN_LENGTH = 5
TYPE_MATCH_BONUS = 0.5

# A word this short is too often part of another one ("dal" in "sandal", "सल" in "मसला"), and has
# too few trigrams to compare. It has to be a word of its own.
SHORT_WORD = 3
_LETTER = "[:alpha:]ऀ-ॿ"  # Devanagari vowel signs are not letters to every PostgreSQL
_ENDINGS = "(?:e?s|को|का|की|मा|ले|लाई|हरू)?"  # "bags", "दालको"


def like_escape(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _no_more(character: str, look: str) -> str:
    """No letter beside a letter and no digit beside a digit, so that "kg" is found in "1kg" and
    "5" is not found in "15"."""
    kind = "0-9" if character in "0123456789" else _LETTER
    return f"({look}[{kind}])"


def _whole_word(term: str) -> str:
    before, after = _no_more(term[0], "?<!"), _no_more(term[-1], "?!")
    endings = "" if term[-1] in "0123456789" else _ENDINGS
    return f"{before}{re.escape(term)}{endings}{after}"


def _start_of_word(term: str) -> str:
    return f"{_no_more(term[0], '?<!')}{re.escape(term)}"


def _has(column: ColumnElement[str], term: str, *, starts: bool) -> ColumnElement[bool]:
    """The column has the term in it. With `starts`, a short term may be the start of a word."""
    if len(term) > SHORT_WORD:
        return column.ilike(f"%{like_escape(term)}%", escape="\\")
    return column.op("~*")(_start_of_word(term) if starts else _whole_word(term))


def starts_a_word(term: str, text: str) -> bool:
    """The same for a text at hand: a longer term may also be inside a word."""
    if len(term) > SHORT_WORD:
        return term in text.lower()
    return any(word.startswith(term) for word in re.split(r"[\s&/-]+", text.lower()))


def _fuzzy_threshold(term: str) -> float:
    return FUZZY_THRESHOLD if term.isascii() else NEPALI_THRESHOLD


def telling(search: Sequence[Sequence[str]]) -> Sequence[Sequence[str]]:
    """The words that say what is wanted, when not every word has to match: the "iphone" of
    "iphone 5", or else everything with a 5 comes along."""
    return [terms for terms in search if not all(term.isdigit() for term in terms)] or search


def _columns() -> list[ColumnElement[str]]:
    return [
        func.coalesce(col, "")
        for col in (Product.name_en, Product.name_ne, Product.name_romanized, Product.brand)
    ]


def term_matches(
    terms: Sequence[str], *, similar: bool = False, starts: bool = False
) -> ColumnElement[bool]:
    """True when any column has any term, or (for longer terms) a close fuzzy match. `starts` is
    for a word that is still being typed; `similar` is looser in both ways."""
    min_length = SIMILAR_MIN_LENGTH if similar else SHORT_WORD + 1
    conditions: list[ColumnElement[bool]] = []
    for col in _columns():
        for term in terms:
            conditions.append(_has(col, term, starts=starts or similar))
            if len(term) >= min_length:
                least = SIMILAR_THRESHOLD if similar else _fuzzy_threshold(term)
                conditions.append(func.word_similarity(term, col) >= least)
    return or_(*conditions)


def term_score(terms: Sequence[str], *, starts: bool = False) -> ColumnElement[float]:
    """Best word similarity of any term against any column (1.0 for a whole-word hit), plus a
    bonus when the term names the kind of product, so phones outrank phone holders for "mobile".
    The search words say what kind it is; a seller's own product has only its Nepali name."""
    similarity = func.greatest(
        *[func.word_similarity(term, col) for col in _columns() for term in terms]
    )
    kind = func.coalesce(Product.name_romanized, Product.name_ne, "")
    names_type = or_(*[_has(kind, term, starts=starts) for term in terms])
    return similarity + case((names_type, TYPE_MATCH_BONUS), else_=0.0)
