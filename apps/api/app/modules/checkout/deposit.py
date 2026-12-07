"""The COD deposit rule for high-risk orders (ADR 0007). Pure arithmetic, no database.

A high-risk cash-on-delivery order pays part of its total online before the seller ships; the
rider collects the rest at the door. The deposit is a policy choice made by the project owner,
not a figure taken from market data.
"""


def _ceil_div(a: int, b: int) -> int:
    return -(-a // b)


def cod_deposit(
    total_paisa: int,
    delivery_fee_paisa: int,
    *,
    percent_bps: int,
    minimum_paisa: int,
    step_paisa: int,
) -> int:
    """Deposit for one order: the larger of its delivery fee and `percent_bps` of its total,
    rounded up to `step_paisa`, at least `minimum_paisa`, never more than the total.

    The delivery fee floor means a refused parcel at least covers the wasted trip.
    """
    share = _ceil_div(total_paisa * percent_bps, 10_000)
    base = max(delivery_fee_paisa, share)
    rounded = _ceil_div(base, step_paisa) * step_paisa
    return min(max(rounded, minimum_paisa), total_paisa)
