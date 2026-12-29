"""Which word of the shop a misspelled word was meant to be."""

import pytest

from app.modules.search.typos import closest

# Words of a shop, and how many products have them.
WORDS = {
    "shoes": 34,
    "hose": 3,
    "mobile": 29,
    "watch": 8,
    "wash": 17,
    "cooker": 6,
    "cover": 23,
    "laptop": 16,
    "headphone": 4,
    "jacket": 7,
    "refrigerator": 1,
    "shampoo": 11,
    "syampu": 9,
    "sandal": 15,
    "saddle": 1,
    "football": 9,
    "juta": 34,
    "bag": 69,
    "mink": 2,
    "shirt": 12,
    "sheet": 30,
    "gloves": 4,
    "noodles": 19,
    "care": 37,
    "pump": 2,
    "prime": 3,
    "musk": 3,
    "belt": 6,
    "a16": 4,
    "हेडफोन": 4,
    "चार्जर": 12,
    "चिनी": 3,
    "क्रिकेट": 6,
}


@pytest.mark.parametrize(
    ("typed", "meant"),
    [
        ("shose", "shoes"),  # two letters swapped
        ("moblie", "mobile"),
        ("wathc", "watch"),
        ("shrit", "shirt"),  # not "sheet", which has no r
        ("wach", "watch"),  # one is missing: not "wash", which more products have
        ("coker", "cooker"),  # a doubled letter: not "cover"
        ("shooes", "shoes"),  # one too many
        ("leptop", "laptop"),  # a wrong vowel
        ("sandle", "sandal"),
        ("shampu", "shampoo"),
        ("labtop", "laptop"),  # they sound alike
        ("foodball", "football"),
        ("headfone", "headphone"),
        ("hedfone", "headphone"),
        ("jaket", "jacket"),
        ("joota", "juta"),
        ("refrigrator", "refrigerator"),
        ("हेडफन", "हेडफोन"),
        ("चारजर", "चार्जर"),
        ("क्रिकेत", "क्रिकेट"),
    ],
)
def test_a_misspelled_word_is_the_closest_word_of_the_shop(typed: str, meant: str) -> None:
    assert closest(typed, WORDS) == meant


@pytest.mark.parametrize(
    "typed",
    [
        "milk",  # not mink: another consonant makes another word
        "skirt",
        "cake",
        "puma",
        "price",
        "mask",  # nor another vowel in a short one
        "best",
        "bug",  # three letters have too many neighbours
        "a15",  # another model
        "चना",
        "globe",  # and a letter more or less at the end does not help
        "needle",
        "xyzzy",
    ],
)
def test_a_word_that_the_shop_does_not_have_stays_as_it_is(typed: str) -> None:
    assert closest(typed, WORDS) is None


def test_of_two_equally_close_words_the_one_that_more_products_have() -> None:
    assert closest("kettal", {"kettel": 1, "kettle": 9}) == "kettel"  # closer
    assert closest("blankt", {"blankut": 2, "blanket": 5}) == "blanket"


def test_an_unfinished_word_is_the_start_of_one() -> None:
    assert closest("refreg", WORDS) is None
    assert closest("refreg", WORDS, unfinished=True) == "refrigerator"
