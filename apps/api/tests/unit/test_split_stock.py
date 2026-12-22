"""How one stock figure of the sample catalogue is divided over a product's sizes."""

import pytest

from app.modules.catalog.importing import split_stock

SHOES = ("EU 40", "EU 41", "EU 42", "EU 43", "EU 44", "EU 45")


@pytest.mark.parametrize("total", [0, 1, 2, 5, 17, 63, 120])
def test_the_sizes_add_up_to_the_stock_there_was(total: int) -> None:
    parts = split_stock(total, len(SHOES), "A0371-S011")

    assert sum(parts) == total
    assert len(parts) == len(SHOES)
    assert min(parts) >= 0


def test_the_same_listing_is_always_divided_the_same_way() -> None:
    assert split_stock(63, 6, "A0371-S011") == split_stock(63, 6, "A0371-S011")


def test_middle_sizes_get_more_than_the_ends() -> None:
    many = [split_stock(100, 6, f"P{n}-S001") for n in range(50)]
    average = [sum(parts[i] for parts in many) / len(many) for i in range(6)]

    assert min(average[2:4]) > max(average[0], average[5]) * 1.5


def test_some_sizes_are_sold_out_and_most_are_not() -> None:
    many = [split_stock(60, 6, f"P{n}-S001") for n in range(100)]
    sold_out = sum(0 in parts for parts in many)

    assert 20 <= sold_out <= 60
