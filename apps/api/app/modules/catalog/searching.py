"""How a search is read (ADR 0004). When the shop does not have a word, and has one close to it, the
spelling is corrected. Then every word has to match, or some, or only words that look alike."""

from collections.abc import Callable, Iterable, Iterator, Mapping
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.modules.catalog import word_repository
from app.modules.catalog.search_match import SearchMatch
from app.modules.search import service as search_service
from app.modules.search.service import SearchQuery
from app.modules.search.typos import can_be_misspelled, closest

Synonyms = Mapping[str, frozenset[str]]


@dataclass(frozen=True)
class Reading:
    query: SearchQuery
    match: SearchMatch = "all"
    corrected: bool = False


def readings(
    session: Session, typed: SearchQuery, synonyms: Synonyms, *, typing: bool, as_typed: bool
) -> Iterator[Reading]:
    """The ways to read a search, the best one first. `typing`: its last word may be unfinished."""
    meant = None if as_typed else correct(session, typed, synonyms, typing=typing)
    for query in (meant, typed):
        if query is None:
            continue
        corrected = query is meant
        yield Reading(query, "all", corrected)
        if len(query.tokens) > 1:
            yield Reading(query, "any", corrected)
        if not typing and not query.is_empty:  # look-alikes need the note on the results page
            yield Reading(query, "similar", corrected)


def first_that_finds[Row](
    ways: Iterable[Reading], fetch: Callable[[Reading], list[Row]]
) -> tuple[Reading, list[Row]] | None:
    for reading in ways:
        if rows := fetch(reading):
            return reading, rows
    return None


def same_reading(
    session: Session, typed: SearchQuery, synonyms: Synonyms, match: SearchMatch, corrected: bool
) -> Reading:
    """For a later page, what its first page was read as."""
    meant = correct(session, typed, synonyms) if corrected else None
    return Reading(meant or typed, match, corrected=meant is not None)


def correct(
    session: Session, typed: SearchQuery, synonyms: Synonyms, *, typing: bool = False
) -> SearchQuery | None:
    """The search with its misspelled words replaced. None: there is nothing to correct."""
    unknown = _unknown_words(session, typed, synonyms, typing)
    if not unknown:
        return None
    in_use = word_repository.words_in_use(session)
    words = typed.text.split()
    meant = {}
    for word, forms in unknown.items():
        unfinished = typing and word == words[-1]
        close = (closest(form, in_use, unfinished=unfinished) for form in forms)
        meant[word] = next(filter(None, close), word)
    text = " ".join(meant.get(word, word) for word in words)
    return search_service.parse_query(text, synonyms) if text != typed.text else None


def _unknown_words(
    session: Session, typed: SearchQuery, synonyms: Synonyms, typing: bool
) -> dict[str, tuple[str, ...]]:
    """The words that neither the tables nor the products have, each with its other forms."""
    unsure = {
        word: forms
        for word, forms in zip(typed.tokens, typed.expansions, strict=True)
        if can_be_misspelled(word) and not search_service.is_a_word(word, synonyms)
    }
    if not unsure:
        return {}
    there = word_repository.found_as_written(session, list(unsure.values()), starts=typing)
    return {word: unsure[word] for word, found in zip(unsure, there, strict=True) if not found}
