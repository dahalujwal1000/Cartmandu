"""Coupon arithmetic (ADR 0015). Pure functions, integer paisa only.

A coupon discounts the items, never delivery. Cartmandu pays for the discount: sellers are paid
as if the full price was charged, so the discount is split across a checkout's orders only to
show each order's share and to fund it from the promotion account when escrow releases it.
"""

import re
from collections.abc import Sequence

CODE_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9-]{2,18}[A-Z0-9]$")


def normalise_code(raw: str) -> str:
    """What the buyer typed, as stored: no spaces, upper case."""
    return "".join(raw.split()).upper()


def discount_for(
    kind: str, value: int, max_discount_paisa: int | None, items_subtotal_paisa: int
) -> int:
    """The discount on an items subtotal.

    percent: `value` whole percent of the subtotal, rounded down to the paisa, at most the cap.
    fixed: `value` paisa. Never more than the subtotal: a coupon cannot make items free plus.
    """
    if items_subtotal_paisa <= 0:
        return 0
    if kind == "percent":
        amount = items_subtotal_paisa * value // 100
        if max_discount_paisa is not None:
            amount = min(amount, max_discount_paisa)
    elif kind == "fixed":
        amount = value
    else:
        raise ValueError(f"unknown coupon kind {kind!r}")
    return max(0, min(amount, items_subtotal_paisa))


def allocate(discount_paisa: int, subtotals: Sequence[int]) -> list[int]:
    """Split a discount across orders in proportion to their items subtotals.

    Largest remainder method: shares add up to the discount exactly, and no share exceeds its
    order's subtotal. Ties go to the earlier order, so the split is the same every time.
    """
    total = sum(subtotals)
    if discount_paisa < 0 or any(s < 0 for s in subtotals):
        raise ValueError("amounts must not be negative")
    if discount_paisa > total:
        raise ValueError("discount exceeds the subtotal")
    if discount_paisa == 0:
        return [0] * len(subtotals)
    shares = [discount_paisa * s // total for s in subtotals]
    remainders = [discount_paisa * s % total for s in subtotals]
    left = discount_paisa - sum(shares)
    for i in sorted(range(len(subtotals)), key=lambda i: (-remainders[i], i))[:left]:
        shares[i] += 1
    return shares
