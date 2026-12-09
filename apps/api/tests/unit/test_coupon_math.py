"""Coupon arithmetic (ADR 0015): discounts and how they split across a checkout's orders."""

import random

import pytest

from app.modules.checkout.coupons import CODE_PATTERN, allocate, discount_for, normalise_code


class TestDiscount:
    def test_percent_rounds_down_to_the_paisa(self) -> None:
        assert discount_for("percent", 10, None, 123_457) == 12_345

    def test_percent_stops_at_the_cap(self) -> None:
        assert discount_for("percent", 10, 50_000, 1_000_000) == 50_000
        assert discount_for("percent", 10, 50_000, 300_000) == 30_000

    def test_fixed_never_exceeds_the_items(self) -> None:
        assert discount_for("fixed", 20_000, None, 150_000) == 20_000
        assert discount_for("fixed", 20_000, None, 15_000) == 15_000

    def test_hundred_percent_is_the_whole_subtotal(self) -> None:
        assert discount_for("percent", 100, None, 99_999) == 99_999

    def test_nothing_to_discount(self) -> None:
        assert discount_for("percent", 10, None, 0) == 0

    def test_unknown_kind_is_an_error(self) -> None:
        with pytest.raises(ValueError):
            discount_for("bogo", 1, None, 100)


class TestAllocate:
    def test_proportional_split(self) -> None:
        assert allocate(30_000, [200_000, 100_000]) == [20_000, 10_000]

    def test_leftover_paisa_go_to_the_largest_remainders(self) -> None:
        assert allocate(100, [300, 300, 300]) == [34, 33, 33]
        assert allocate(10, [3, 7]) == [3, 7]

    def test_zero_discount(self) -> None:
        assert allocate(0, [5, 6]) == [0, 0]

    def test_refuses_more_than_the_subtotal(self) -> None:
        with pytest.raises(ValueError):
            allocate(12, [5, 6])
        with pytest.raises(ValueError):
            allocate(-1, [5])

    def test_random_splits_add_up_and_fit(self) -> None:
        rng = random.Random(15)  # noqa: S311 - test data, not security
        for _ in range(2_000):
            subtotals = [rng.randint(0, 5_000_000) for _ in range(rng.randint(1, 5))]
            if sum(subtotals) == 0:
                continue
            discount = rng.randint(0, sum(subtotals))
            shares = allocate(discount, subtotals)
            assert sum(shares) == discount
            assert all(0 <= share <= sub for share, sub in zip(shares, subtotals, strict=True))


def test_codes_are_normalised_and_checked() -> None:
    assert normalise_code(" dashain 25 ") == "DASHAIN25"
    assert CODE_PATTERN.match("NEW-USER")
    assert not CODE_PATTERN.match("AB")  # too short
    assert not CODE_PATTERN.match("-ABC")
    assert not CODE_PATTERN.match("ABC_D")
