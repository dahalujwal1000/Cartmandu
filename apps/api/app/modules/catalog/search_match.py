"""How the words of a search are matched with products (ADR 0004): conditions and scores in SQL."""

import re
from collections.abc import Sequence
from typing import Literal

from sqlalchemy import ColumnElement, SQLColumnExpression, and_, case, func, or_, select
from sqlalchemy.orm import aliased

from app.modules.catalog.models import Category, Product
from app.modules.search.departments import department_of
from app.modules.search.spelling import fold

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
NAME_BONUS = 0.1
SHARED_NAME = 0.5  # "Kids' Shoes" for "boys shoes": less than "Boys' Shoes", more than "Baby Shoes"

SPELLED = (Product.spelled_name, Product.spelled_kind)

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


def _has(column: SQLColumnExpression[str], term: str, *, starts: bool) -> ColumnElement[bool]:
    """The column has the term in it. With `starts`, a short term may be the start of a word."""
    if len(term) > SHORT_WORD:
        return column.ilike(f"%{like_escape(term)}%", escape="\\")
    return column.op("~*")(_start_of_word(term) if starts else _whole_word(term))


def has_word(term: str, *, starts: bool = False) -> ColumnElement[bool]:
    """The product has the term letter for letter, in any spelling that sounds the same."""
    return or_(*[_has(text, fold(term), starts=starts) for text in SPELLED])


def starts_a_word(term: str, text: str) -> bool:
    """The same for a text at hand: a longer term may also be inside a word."""
    term, text = fold(term), fold(text)
    if len(term) > SHORT_WORD:
        return term in text.lower()
    return any(word.startswith(term) for word in re.split(r"[\s&/-]+", text.lower()))


def _fuzzy_threshold(term: str) -> float:
    return FUZZY_THRESHOLD if term.isascii() else NEPALI_THRESHOLD


def telling(search: Sequence[Sequence[str]]) -> Sequence[Sequence[str]]:
    """The words that say what is wanted, when not every word has to match: the "iphone" of
    "iphone 5", or else everything with a 5 comes along."""
    return [terms for terms in search if not all(term.isdigit() for term in terms)] or search


def _in_categories(slugs: Sequence[str]) -> ColumnElement[bool]:
    """In one of them, or in a subcategory of one."""
    parent = aliased(Category)
    ids = (
        select(Category.id)
        .outerjoin(parent, parent.id == Category.parent_id)
        .where(or_(Category.slug.in_(slugs), parent.slug.in_(slugs)))
    )
    return Product.category_id.in_(ids)


def _named_for(words: Sequence[str]) -> ColumnElement[bool]:
    """ "Kids' tricycle". Whole words only: no "gents" in "detergents"."""
    return Product.spelled_name.op("~*")("|".join(_whole_word(fold(word)) for word in words))


def for_whom(search: Sequence[Sequence[str]]) -> Sequence[ColumnElement[bool]]:
    """What a search for "boys" leaves out: a name that says "Girls'" and not "Boys'". Nothing when
    the search names both."""
    parts = [part for terms in search if (part := department_of(terms[0]))]
    asked = {word for part in parts for word in part.words}
    return [
        or_(~_named_for(part.others), _named_for(part.words))
        for part in parts
        if part.others and asked.isdisjoint(part.others)
    ]


def is_none_of(things: Sequence[str]) -> ColumnElement[bool]:
    """The product is not called one of these (`SearchQuery.not_meant`)."""
    return and_(*[~text.ilike(f"%{like_escape(fold(t))}%") for t in things for text in SPELLED])


def term_matches(
    terms: Sequence[str], *, similar: bool = False, starts: bool = False
) -> ColumnElement[bool]:
    """True when the product has any term. The first one is what the shopper typed: a word that is
    close to it counts too, unless it is short. `starts` is for a word that is still being typed;
    `similar` is looser in both ways. A word for a part of the shop means all that is there."""
    if part := department_of(terms[0]):
        added = [has_word(term) for term in terms[1:] if department_of(term) is None]  # by an admin
        there = _in_categories((part.home, *part.beside))
        return or_(there, _named_for(part.words), *added)
    typed = fold(terms[0])
    conditions = [has_word(term, starts=starts or similar) for term in terms]
    if len(typed) >= (SIMILAR_MIN_LENGTH if similar else SHORT_WORD + 1):
        least = SIMILAR_THRESHOLD if similar else _fuzzy_threshold(typed)
        conditions += [func.word_similarity(typed, text) >= least for text in SPELLED]
    return or_(*conditions)


def term_score(terms: Sequence[str], *, starts: bool = False) -> ColumnElement[float]:
    """Best word similarity of any term (1.0 for a whole-word hit), plus a bonus when the term
    names the kind of product, so phones outrank phone holders for "mobile". The more of the kind
    the term fills, the larger it is: a phone is "mobile phone", a cover "mobile cover phone case
    ...". A little more for a word in the product's own name settles a kind that is shared:
    "cap" and "belt" are both "belt cap". Of a part of the shop, what is there comes first, then
    what says so in its name."""
    if part := department_of(terms[0]):
        there = case((_in_categories((part.home,)), 1.0 + TYPE_MATCH_BONUS), else_=0.0)
        named = [(_named_for(part.words), 1.0 + NAME_BONUS)]
        if part.shared:
            named.append((_named_for(part.shared), SHARED_NAME))
        return there + case(*named, else_=0.0)
    folded = [fold(term) for term in terms]
    similarity = func.greatest(
        *[func.word_similarity(term, text) for term in folded for text in SPELLED]
    )
    names_kind = or_(*[_has(Product.spelled_kind, term, starts=starts) for term in folded])
    fills_kind = func.greatest(*[func.similarity(term, Product.spelled_kind) for term in folded])
    word = _start_of_word if starts else _whole_word
    in_name = or_(*[Product.spelled_name.op("~*")(word(term)) for term in folded])
    return (
        similarity
        + case((names_kind, TYPE_MATCH_BONUS + fills_kind), else_=0.0)
        + case((in_name, NAME_BONUS), else_=0.0)
    )
