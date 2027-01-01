"""Transliteration table, tested with a fixed word list (AGENTS.md 8.5)."""

import pytest

from app.modules.search.departments import department_of
from app.modules.search.service import (
    MAX_QUERY_LENGTH,
    MAX_TOKENS,
    SYNONYM_GROUPS,
    normalize,
    parse_query,
)

# (Romanized as typed, Devanagari, English): each must find the other two.
WORD_LIST = [
    ("juta", "जुत्ता", "shoes"),
    ("chiya", "चिया", "tea"),
    ("chamal", "चामल", "rice"),
    ("chauchau", "चाउचाउ", "noodles"),
    ("ghadi", "घडी", "watch"),
    ("pankha", "पंखा", "fan"),
    ("sabun", "साबुन", "soap"),
    ("kitab", "किताब", "book"),
    ("chappal", "चप्पल", "sandal"),
    ("khukri", "खुकुरी", "khukuri"),
    ("mobail", "मोबाइल", "mobile"),
    ("kambal", "कम्बल", "blanket"),
]


@pytest.mark.parametrize(("romanized", "devanagari", "english"), WORD_LIST)
def test_each_spelling_expands_to_the_others(romanized: str, devanagari: str, english: str) -> None:
    for word in (romanized, devanagari, english):
        (expansion,) = parse_query(word).expansions
        assert {romanized, devanagari, english} <= set(expansion), word


def test_multi_word_synonyms_stay_together() -> None:
    query = parse_query("Dhaka Topi")

    assert query.tokens == ("dhaka topi",)
    assert "ढाका टोपी" in query.expansions[0]


def test_unknown_words_are_kept_as_typed() -> None:
    query = parse_query("Goldstar juta")

    assert query.tokens == ("goldstar", "juta")
    assert query.expansions[0] == ("goldstar",)


def test_plural_falls_back_to_singular() -> None:
    assert "shoe" in parse_query("shoes").expansions[0]
    assert "मोबाइल" in parse_query("phones").expansions[0]


def test_normalize_unifies_case_spacing_and_unicode_forms() -> None:
    # The same letter typed as one code point or as NA + NUKTA must compare equal.
    assert normalize("\u0929") == normalize("\u0928\u093c")
    # Both spellings of QA, including the composition-excluded U+0958, give one form.
    assert normalize("\u0958") == normalize("\u0915\u093c")
    assert normalize("  JUTA\t  Nike!! ") == "juta nike"
    assert normalize("%_'; DROP") == "_ drop"


def test_the_word_as_typed_comes_first() -> None:
    """Only that one can have a typo, so only that one is compared letter by letter."""
    assert [terms[0] for terms in parse_query("shoes rice cooker juta").expansions] == [
        "rice cooker",
        "shoes",
        "juta",
    ]


def test_a_possessive_is_the_word_itself() -> None:
    assert normalize("Men's shoes") == "men shoes"
    assert normalize("Levi\u2019s jeans") == "levi jeans"
    assert normalize("L'Oreal") == "l oreal"


def test_empty_and_oversized_queries() -> None:
    assert parse_query("   ").is_empty
    assert parse_query(None).is_empty
    assert len(normalize("a" * 500)) == MAX_QUERY_LENGTH
    assert len(parse_query("a b c d e f g h").tokens) == MAX_TOKENS


def test_every_group_has_a_devanagari_and_a_latin_word() -> None:
    for group in SYNONYM_GROUPS:
        assert any("ऀ" <= ch <= "ॿ" for w in group for ch in w), group
        assert any(w.isascii() for w in group), group


@pytest.mark.parametrize(("one", "other"), [("jhola", "झोला"), ("bag", "ब्याग"), ("rice", "चामल")])
def test_both_scripts_mean_exactly_the_same(one: str, other: str) -> None:
    """Not only the same products: the same words, or else they come in another order."""
    (first,), (second,) = parse_query(one).expansions, parse_query(other).expansions
    assert set(first) == set(second)


@pytest.mark.parametrize(
    ("word", "slug"),
    [
        ("kids", "kids-fashion"),
        ("child", "kids-fashion"),
        ("बालबालिका", "kids-fashion"),
        ("बच्चाको", "kids-fashion"),
        ("बच्चाहरूको", "kids-fashion"),
        ("bachcha", "kids-fashion"),
        ("boys", "kids-fashion-boys-clothes"),
        ("केटी", "kids-fashion-girls-clothes"),
        ("men", "mens-fashion"),
        ("ladies", "womens-fashion"),
        ("महिला", "womens-fashion"),
    ],
)
def test_a_word_can_name_a_department(word: str, slug: str) -> None:
    department = department_of(word)
    assert department is not None
    assert department.home == slug


@pytest.mark.parametrize("word", ["", "ko", "को", "kidney", "mention", "phone"])
def test_other_words_name_no_department(word: str) -> None:
    assert department_of(word) is None


def test_one_word_is_not_what_a_longer_name_means() -> None:
    assert parse_query("rice").not_meant == ("rice cooker",)
    assert parse_query("चामल").not_meant == ("rice cooker",)
    assert parse_query("jhola").not_meant == ("bean bag",)
    assert parse_query("rice cooker").not_meant == ()
    assert parse_query("cooker").not_meant == ()
    # With more words the shopper has said more, in whatever order.
    assert parse_query("cooker for rice").not_meant == ()


@pytest.mark.parametrize(
    ("text", "tokens"),
    [
        ("keta ko jutta", ("keta", "jutta")),
        ("shoes for boys", ("shoes", "boys")),
        ("boys and girls shoes", ("boys", "girls", "shoes")),
        ("केटा र केटीको जुत्ता", ("केटा", "केटीको", "जुत्ता")),
        ("ko", ("ko",)),
    ],
)
def test_little_words_are_not_searched_for(text: str, tokens: tuple[str, ...]) -> None:
    assert parse_query(text).tokens == tokens
