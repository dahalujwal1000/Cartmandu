"""Commission rounding and posting shapes from ADR 0002."""

import pytest

from app.modules.escrow import ledger
from app.modules.escrow.models import Direction, LedgerAccount

A = LedgerAccount


@pytest.mark.parametrize(
    ("amount", "bps", "expected"),
    [
        (100_000, 500, 5_000),  # Rs 1,000 at 5% = Rs 50
        (10, 500, 1),  # 0.5 paisa rounds half up
        (9, 500, 0),  # 0.45 paisa rounds down
        (30, 500, 2),  # 1.5 rounds half up
        (0, 500, 0),
        (123_457, 0, 0),
        (391_000, 500, 19_550),
    ],
)
def test_commission_rounds_half_up(amount: int, bps: int, expected: int) -> None:
    assert ledger.commission(amount, bps) == expected


def test_commission_rejects_negative_input() -> None:
    with pytest.raises(ValueError):
        ledger.commission(-1, 500)


def test_move_is_one_debit_and_one_credit() -> None:
    legs = ledger.move(A.BUYER, A.ESCROW, 2_500)
    assert legs == [
        ledger.Leg(A.BUYER, Direction.DEBIT, 2_500),
        ledger.Leg(A.ESCROW, Direction.CREDIT, 2_500),
    ]
    assert ledger.move(A.BUYER, A.ESCROW, 0) == []
    with pytest.raises(ValueError):
        ledger.move(A.BUYER, A.ESCROW, -5)


def test_release_splits_between_seller_and_platform() -> None:
    legs = ledger.release({A.ESCROW: 100_000}, 500)
    assert ledger.is_balanced(legs)
    bal = ledger.balances(legs)
    assert bal[A.ESCROW] == -100_000
    assert bal[A.SELLER] == 95_000
    assert bal[A.PLATFORM] == 5_000


def test_release_from_cash_and_deposit_together() -> None:
    legs = ledger.release({A.COD_COLLECTED: 80_000, A.ESCROW: 20_000}, 500)
    assert ledger.is_balanced(legs)
    bal = ledger.balances(legs)
    assert bal[A.SELLER] + bal[A.PLATFORM] == 100_000
    assert bal[A.COD_COLLECTED] == -80_000 and bal[A.ESCROW] == -20_000


def test_release_of_nothing_is_no_posting() -> None:
    assert ledger.release({A.ESCROW: 0}, 500) == []


def test_release_without_commission_credits_only_the_seller() -> None:
    legs = ledger.release({A.ESCROW: 999}, 0)
    assert [leg.account for leg in legs] == [A.ESCROW, A.SELLER]


def test_unbalanced_legs_are_detected() -> None:
    legs = [ledger.Leg(A.BUYER, Direction.DEBIT, 10), ledger.Leg(A.ESCROW, Direction.CREDIT, 9)]
    assert not ledger.is_balanced(legs)


def test_consolidate_merges_legs_for_the_same_account_and_direction() -> None:
    legs = ledger.move(A.SELLER, A.BUYER, 900) + ledger.move(A.PLATFORM, A.BUYER, 100)
    merged = ledger.consolidate(legs)
    assert merged == [
        ledger.Leg(A.SELLER, Direction.DEBIT, 900),
        ledger.Leg(A.BUYER, Direction.CREDIT, 1_000),
        ledger.Leg(A.PLATFORM, Direction.DEBIT, 100),
    ]
    assert ledger.is_balanced(merged)
