"""One name per size in the whole shop, sizes in their order, and a SKU for each (ADR 0040)."""

import pytest

from app.modules.catalog.sizes import ages_of, by_kind, clean_size, in_size_order, sized_sku

SHOES = "mens-fashion-footwear"
CLOTHES = "mens-fashion-clothing"


@pytest.mark.parametrize(
    ("typed", "category", "name"),
    [
        ("eu41", SHOES, "EU 41"),
        ("  EU   41 ", SHOES, "EU 41"),
        ("41", SHOES, "EU 41"),  # what a shop in Nepal says and writes
        ("41", "womens-fashion-bags-footwear", "EU 41"),
        ("४१", SHOES, "EU 41"),
        ("42.5", SHOES, "EU 42.5"),
        ("7", SHOES, "7"),  # no shoe has EU 7: this is a UK size
        ("uk 7.5", SHOES, "UK 7.5"),
        ("32", CLOTHES, "32"),  # the waist of a pair of jeans
        ("6 \u2013 7 Years", CLOTHES, "6-7 years"),
        ("3-6 month", CLOTHES, "3-6 months"),
        ("६\u2013९ महिना", CLOTHES, "6-9 months"),
        ("१\u2013२ वर्ष", CLOTHES, "1-2 years"),
        ("२-३ वर्षहरू", CLOTHES, "2-3 वर्षहरू"),
        ("१ वर्ष", CLOTHES, "1 वर्ष"),
        ("xl", CLOTHES, "XL"),
        ("2xl", CLOTHES, "XXL"),
        ("xxxl", CLOTHES, "3XL"),
        ("Free  size", CLOTHES, "Free size"),
        ("सानो", CLOTHES, "सानो"),
    ],
)
def test_a_size_gets_the_name_it_has_everywhere(typed: str, category: str, name: str) -> None:
    assert clean_size(typed, category) == name


@pytest.mark.parametrize(
    ("given", "in_order"),
    [
        (["EU 10", "EU 9", "EU 41"], ["EU 9", "EU 10", "EU 41"]),
        (["XL", "S", "3XL", "M", "XXL"], ["S", "M", "XL", "XXL", "3XL"]),
        (["8-9 years", "6-7 years"], ["6-7 years", "8-9 years"]),
        (["1-2 years", "12-18 months", "3-6 months"], ["3-6 months", "12-18 months", "1-2 years"]),
        (["EU 42.5", "EU 42"], ["EU 42", "EU 42.5"]),
        # Nothing says which of these is larger, so they stay as the seller gave them.
        (["500 ml", "1 L"], ["500 ml", "1 L"]),
        (["Single", "Double", "King"], ["Single", "Double", "King"]),
        (["S", "Free size", "M"], ["S", "Free size", "M"]),
    ],
)
def test_sizes_go_from_small_to_large(given: list[str], in_order: list[str]) -> None:
    assert in_size_order(given) == in_order


def test_the_sku_of_a_size_ends_with_the_size() -> None:
    assert sized_sku("SHOE-1", "EU 41") == "SHOE-1-EU41"
    assert sized_sku("SHOE-1", "7.5") == "SHOE-1-7.5"  # not the same as 75
    assert sized_sku("SHOE-1", "Free size") == "SHOE-1-FREESIZE"


def test_a_size_in_nepali_letters_has_no_sku_of_its_own() -> None:
    assert sized_sku("SHOE-1", "सानो") is None


def test_a_buyers_size_is_a_shoe_a_letter_or_a_waist() -> None:
    found = [
        ("EU 41", "sports-outdoor-team-sports"),
        ("EU 41", "mens-fashion-footwear"),
        ("EU 9.5", "mens-fashion-footwear"),
        ("XL", "mens-fashion-clothing"),
        ("S", "womens-fashion-ethnic-wear"),
        ("32", "mens-fashion-clothing"),
        ("30", "mens-fashion-clothing"),
    ]

    assert by_kind(found) == [
        ("shoes", ["EU 9.5", "EU 41"]),
        ("clothes", ["S", "XL"]),
        ("waist", ["30", "32"]),
    ]


def test_the_ages_of_children_are_a_list_of_their_own() -> None:
    """Released apps have no heading for a new kind of size, so it is not among the kinds."""
    found = [
        ("2-3 years", "kids-fashion-girls-clothes"),
        ("6-9 months", "kids-fashion-baby-clothes"),
        ("2-3 years", "kids-fashion-boys-clothes"),
        ("EU 24", "kids-fashion-footwear"),
        ("500 ml", "groceries-drinks"),
    ]

    assert ages_of(found) == ["6-9 months", "2-3 years"]
    assert by_kind(found) == [("shoes", ["EU 24"])]


def test_other_sizes_are_nobodys_size() -> None:
    assert by_kind([("500 ml", "groceries-drinks"), ("24", "home-kitchen"), ("UK 8", "x")]) == []
