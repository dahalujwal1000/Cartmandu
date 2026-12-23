"""Nepali words that sound alike are spelled in more than one way, also by careful writers."""

import json
from pathlib import Path

import pytest

from app.modules.search.service import parse_query
from app.modules.search.spelling import fold

CATALOGUE = Path(__file__).resolve().parents[4] / "data" / "catalogue"

ALIKE = [
    ("जुत्ता", "जुता"),  # doubled letters
    ("चप्पल", "चपल"),
    ("टोपी", "टोपि"),  # long and short vowels
    ("साबुन", "साबून"),
    ("मोबाइल", "मोबाईल"),
    ("चिनी", "चीनी"),
    ("मोबाइल", "मोवाइल"),  # ब and व
    ("सर्ट", "शर्ट"),  # स, श and ष
    ("कम्बल", "कंबल"),  # ways to write a nasal
    ("पंखा", "पङ्खा"),
    ("सामसुङ", "सामसुंग"),
    ("सामसुङ", "सामसुङ्ग"),
    ("सिंगिङ", "सिङ्गिङ"),
    ("ऊँट", "उंट"),
    ("र्\u200dयाक", "र्याक"),  # an invisible joiner
]


@pytest.mark.parametrize(("one", "other"), ALIKE)
def test_words_that_sound_alike_are_the_same(one: str, other: str) -> None:
    assert fold(one) == fold(other)


@pytest.mark.parametrize(
    ("one", "other"), [("सल", "सर"), ("कप", "केप"), ("दाल", "दल"), ("चिया", "चुरा"), ("माला", "मला")]
)
def test_other_words_stay_apart(one: str, other: str) -> None:
    assert fold(one) != fold(other)


def test_words_in_latin_letters_stay_as_they_are() -> None:
    assert fold("bottle 20W-40 A15") == "bottle 20W-40 A15"


def test_doing_it_twice_changes_nothing() -> None:
    file = CATALOGUE / "names_ne.json"
    if not file.exists():
        pytest.skip("data/ is not part of the API image")
    for name in json.loads(file.read_text(encoding="utf-8")).values():
        assert fold(fold(name)) == fold(name), name


@pytest.mark.parametrize(
    ("typed", "means"),
    [("जुता", "shoes"), ("टोपि", "topi"), ("कंबल", "blanket"), ("राईस कूकर", "rice cooker")],
)
def test_synonyms_are_found_in_any_spelling(typed: str, means: str) -> None:
    (expansion,) = parse_query(typed).expansions

    assert means in expansion


def test_an_invisible_joiner_does_not_split_a_word() -> None:
    assert len(parse_query("र्\u200dयाक").tokens) == 1
