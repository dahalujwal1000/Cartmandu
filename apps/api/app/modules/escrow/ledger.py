"""Ledger arithmetic: commission, posting shapes and balances (ADR 0002). Pure functions.

Notation: a leg moves value out of the debited account and into the credited one.
balance(account) = credits - debits.
"""

from collections.abc import Iterable
from dataclasses import dataclass

from app.modules.escrow.models import Direction, LedgerAccount

A = LedgerAccount


@dataclass(frozen=True)
class Leg:
    account: LedgerAccount
    direction: Direction
    amount_paisa: int


def commission(amount_paisa: int, bps: int) -> int:
    """round_half_up(amount * bps / 10000) in whole paisa, with integer arithmetic only."""
    if amount_paisa < 0 or bps < 0:
        raise ValueError("amount and rate must not be negative")
    return (amount_paisa * bps * 2 + 10_000) // 20_000


def move(source: LedgerAccount, target: LedgerAccount, amount_paisa: int) -> list[Leg]:
    """Debit `source`, credit `target`. A zero amount is no posting at all."""
    if amount_paisa < 0:
        raise ValueError("amount must not be negative")
    if amount_paisa == 0:
        return []
    return [
        Leg(source, Direction.DEBIT, amount_paisa),
        Leg(target, Direction.CREDIT, amount_paisa),
    ]


def release(sources: dict[LedgerAccount, int], bps: int) -> list[Leg]:
    """Pay out held money: debit each source, platform takes commission, seller the rest."""
    total = sum(sources.values())
    if total == 0:
        return []
    fee = commission(total, bps)
    legs = [Leg(acct, Direction.DEBIT, amt) for acct, amt in sources.items() if amt > 0]
    legs.append(Leg(A.SELLER, Direction.CREDIT, total - fee))
    if fee > 0:
        legs.append(Leg(A.PLATFORM, Direction.CREDIT, fee))
    return [leg for leg in legs if leg.amount_paisa > 0]


def consolidate(legs: Iterable[Leg]) -> list[Leg]:
    """One leg per account and direction (the ledger's unique key), amounts added, order kept."""
    totals: dict[tuple[LedgerAccount, Direction], int] = {}
    for leg in legs:
        key = (leg.account, leg.direction)
        totals[key] = totals.get(key, 0) + leg.amount_paisa
    return [Leg(account, direction, amount) for (account, direction), amount in totals.items()]


def is_balanced(legs: Iterable[Leg]) -> bool:
    debits = credits = 0
    for leg in legs:
        if leg.direction is Direction.DEBIT:
            debits += leg.amount_paisa
        else:
            credits += leg.amount_paisa
    return debits == credits


def balances(legs: Iterable[Leg]) -> dict[LedgerAccount, int]:
    result = dict.fromkeys(LedgerAccount, 0)
    for leg in legs:
        sign = 1 if leg.direction is Direction.CREDIT else -1
        result[leg.account] += sign * leg.amount_paisa
    return result
