"""Synthetic cash-on-delivery orders with outcomes (data source row 7; rules in
docs/ml/synthetic-cod-orders.md).

No public data on Nepali COD refusals was found (data source row 5), so these rules are
assumptions written down in one place, not measurements. Results on this data show the method
works, not real-world accuracy.

The generator walks through a year of orders in time order, so every "prior_*" feature counts
only what happened before that order: the same view the API has at checkout.
"""

import math
from dataclasses import asdict, dataclass

import numpy as np

from training.common.seeds import SEED

DAYS = 365
ZONES = ("local", "city", "hill")


@dataclass(frozen=True)
class Rules:
    """Every assumption in one place. Changing one changes the data, and the report says which."""

    buyers: int = 6_000
    orders: int = 30_000
    guest_share: float = 0.30  # buyers who never make an account
    phone_verified_share: float = 0.5  # of account holders
    value_median_npr: float = 2_200.0
    value_sigma: float = 0.8  # lognormal spread of order values
    zone_shares: tuple[float, float, float] = (0.55, 0.30, 0.15)
    address_flag_p_guest: float = 0.15  # chance of each of the 3 address warnings
    address_flag_p_account: float = 0.08
    night_share: float = 0.12
    # Log-odds of a refused or failed COD delivery.
    intercept: float = -3.0
    hidden_tendency: float = 0.9  # per-buyer trait the features only partly reveal
    guest: float = 0.55
    per_log_value: float = 0.45  # per unit of log(value / 2,000)
    zone_city: float = 0.35
    zone_hill: float = 0.7
    per_address_flag: float = 0.35
    night_and_new: float = 0.5  # night order by a guest or an account under 14 days
    new_and_expensive: float = 1.0  # account under 14 days ordering over Rs 6,000
    phone_verified: float = -0.35
    per_log_completed: float = -0.3  # per unit of log(1 + earlier completed orders)
    per_prior_failed: float = 0.9  # per earlier failure, counting at most 3
    per_extra_item: float = 0.15
    noise_sd: float = 0.3


@dataclass(frozen=True)
class CodOrder:
    buyer: int  # for checks only; never a model feature
    day: float  # days since the start of the simulated year, with the time of day
    order_value_paisa: int
    item_count: int
    zone: str
    account_age_days: int
    is_guest: bool
    phone_verified: bool
    prior_completed: int
    prior_failed: int
    address_flags: int
    night_order: bool
    risky: bool  # the label: refused or not delivered


def generate(rules: Rules = Rules(), seed: int = SEED) -> list[CodOrder]:
    rng = np.random.default_rng(seed)
    n = rules.buyers
    guest = rng.random(n) < rules.guest_share
    verified = (~guest) & (rng.random(n) < rules.phone_verified_share)
    tendency = rng.normal(0.0, 1.0, n)
    # Some buyers order far more often than others.
    activity = rng.lognormal(0.0, 1.0, n)
    buyer_of = rng.choice(n, size=rules.orders, p=activity / activity.sum())
    days = np.sort(rng.random(rules.orders) * DAYS)
    # Accounts were made some time before their first order (none for guests).
    head_start = rng.exponential(120.0, n)
    first_day = np.full(n, np.inf)
    completed = np.zeros(n, dtype=int)
    failed = np.zeros(n, dtype=int)

    orders: list[CodOrder] = []
    for day, b in zip(days, buyer_of, strict=True):
        if first_day[b] == np.inf:
            first_day[b] = day
        is_guest = bool(guest[b])
        age = 0 if is_guest else int(day - first_day[b] + head_start[b])
        value_npr = float(
            np.clip(
                rng.lognormal(math.log(rules.value_median_npr), rules.value_sigma), 150, 150_000
            )
        )
        items = 1 + int(rng.poisson(0.6))
        zone_i = int(rng.choice(3, p=rules.zone_shares))
        flag_p = rules.address_flag_p_guest if is_guest else rules.address_flag_p_account
        flags = int(rng.binomial(3, flag_p))  # ward, tole, landmark (as the API checks)
        night = bool(rng.random() < rules.night_share)
        new = (not is_guest) and age < 14

        logit = (
            rules.intercept
            + rules.hidden_tendency * tendency[b]
            + rules.guest * is_guest
            + rules.per_log_value * math.log(value_npr / 2_000)
            + (rules.zone_city if zone_i == 1 else rules.zone_hill if zone_i == 2 else 0.0)
            + rules.per_address_flag * flags
            + rules.night_and_new * (night and (is_guest or new))
            + rules.new_and_expensive * (new and value_npr > 6_000)
            + rules.phone_verified * bool(verified[b])
            + rules.per_log_completed * math.log1p(completed[b])
            + rules.per_prior_failed * min(int(failed[b]), 3)
            + rules.per_extra_item * (items - 1)
            + rng.normal(0.0, rules.noise_sd)
        )
        risky = bool(rng.random() < 1.0 / (1.0 + math.exp(-logit)))
        orders.append(
            CodOrder(
                buyer=int(b),
                day=float(day),
                order_value_paisa=round(value_npr * 100),
                item_count=items,
                zone=ZONES[zone_i],
                account_age_days=age,
                is_guest=is_guest,
                phone_verified=bool(verified[b]),
                prior_completed=int(completed[b]),
                prior_failed=int(failed[b]),
                address_flags=flags,
                night_order=night,
                risky=risky,
            )
        )
        if risky:
            failed[b] += 1
        else:
            completed[b] += 1
    return orders


def as_dicts(orders: list[CodOrder]) -> list[dict[str, object]]:
    return [asdict(o) for o in orders]
