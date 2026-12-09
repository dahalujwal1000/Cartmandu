"""The COD deposit rule (ADR 0007): larger of delivery fee and 10%, up to Rs 10, min Rs 100."""

import pytest

from app.modules.checkout.deposit import cod_deposit

RULE = {"percent_bps": 1_000, "minimum_paisa": 10_000, "step_paisa": 1_000}


@pytest.mark.parametrize(
    ("total", "fee", "expected", "why"),
    [
        (210_000, 10_000, 21_000, "10% of Rs 2,100 beats the Rs 100 fee"),
        (500_000, 0, 50_000, "free delivery: 10% of the order"),
        (150_000, 25_000, 25_000, "remote fee Rs 250 beats 10% (Rs 150)"),
        (123_456, 0, 13_000, "10% is Rs 123.46, rounded up to Rs 130"),
        (50_000, 0, 10_000, "10% is Rs 50, raised to the Rs 100 minimum"),
        (8_000, 5_000, 8_000, "never more than the order total"),
        (1_000_000, 10_000, 100_000, "Rs 10,000 order: Rs 1,000 deposit"),
    ],
)
def test_worked_examples(total: int, fee: int, expected: int, why: str) -> None:
    assert cod_deposit(total, fee, **RULE) == expected, why


@pytest.mark.parametrize("total", [1, 999, 10_000, 99_999, 250_001, 7_654_321])
@pytest.mark.parametrize("fee", [0, 5_000, 25_000])
def test_shape(total: int, fee: int) -> None:
    deposit = cod_deposit(total, fee, **RULE)
    assert 0 < deposit <= total
    if deposit < total:  # capped deposits may be any amount; the rest follow the rule
        assert deposit % 1_000 == 0
        assert deposit >= max(10_000, fee, total // 10)
