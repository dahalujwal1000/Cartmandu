"""Synthetic daily seller sales over the real catalogue (rules in docs/ml/synthetic-sales.md).

Synthetic data: shows the method works, not real-world accuracy. The products and their sellers
are real (the 695-product catalogue); how many of each sell on each day is made up from the
written rules below, because the shop has no sales history yet. Every assumption is a field of
`SalesRules`, and the training report repeats them.
"""

from dataclasses import asdict, dataclass, field
from datetime import date, timedelta

import numpy as np
from numpy.typing import NDArray

from training.common.seeds import SEED

# How much more each category sells at the peak of the festival season (Dashain and Tihar): 1.0
# means twice the usual daily sales. Assumptions, not measurements: clothes, gadgets and gifts
# rise most; everyday groceries least.
FESTIVAL_LIFT = {
    "Women's Fashion": 1.6,
    "Men's Fashion": 1.6,
    "Electronic Devices": 1.4,
    "Electronic Accessories": 1.0,
    "TV & Home Appliances": 1.2,
    "Watches, Bags & Jewellery": 1.2,
    "Nepali Handicrafts": 1.0,
    "Home & Lifestyle": 0.8,
    "Babies & Toys": 0.8,
    "Health & Beauty": 0.6,
    "Groceries & Pets": 0.5,
    "Sports & Outdoor": 0.4,
    "Books & Stationery": 0.3,
    "Automotive & Motorbike": 0.5,
}


@dataclass(frozen=True)
class SalesRules:
    """Every assumption in one place. Changing one changes the data, and the report says which."""

    start: date = date(2025, 1, 1)
    days: int = 730
    base_median: float = 0.8  # median of a product's usual units per day
    base_spread: float = 1.0  # log-normal spread of usual units per day across products
    # Saturday is Nepal's weekly holiday: Monday first, as Python counts weekdays.
    weekday: tuple[float, ...] = (0.95, 0.95, 0.95, 1.0, 1.1, 1.25, 1.0)
    festival_peak_day: int = 285  # day of the year (mid-October) at the season's peak, first year
    festival_drift_days: int = -11  # the next year's peak comes this much earlier (lunar calendar)
    festival_width_days: float = 14.0  # spread of the season around its peak
    trend_spread: float = 0.3  # log change per year, per product
    promo_chance: float = 0.015  # chance a product is on promotion on a given day
    promo_lift: tuple[float, float] = (1.0, 2.0)  # extra sales on a promotion day (+100% to +200%)
    new_share: float = 0.10  # products that go on sale partway through
    dispersion: float = 2.0  # negative binomial shape: smaller is burstier
    festival_lift: dict[str, float] = field(default_factory=lambda: dict(FESTIVAL_LIFT))


def festival_curve(days: list[date], rules: SalesRules) -> NDArray[np.float64]:
    """0 outside the season, 1 at its peak (a bell shape around the peak day of each year)."""
    out = np.zeros(len(days))
    first = days[0].year
    for i, d in enumerate(days):
        peak = date(d.year, 1, 1) + timedelta(
            days=rules.festival_peak_day - 1 + rules.festival_drift_days * (d.year - first)
        )
        gap = (d - peak).days
        out[i] = np.exp(-0.5 * (gap / rules.festival_width_days) ** 2)
    return out


def generate(
    categories: list[str], rules: SalesRules, seed: int = SEED
) -> tuple[NDArray[np.float64], list[date], dict[str, object]]:
    """Daily units, one row per product (in the order given) and one column per day."""
    rng = np.random.default_rng(seed)
    n, t = len(categories), rules.days
    days = [rules.start + timedelta(days=i) for i in range(t)]
    base = rules.base_median * np.exp(rng.normal(0.0, rules.base_spread, n))
    trend = rng.normal(0.0, rules.trend_spread, n)
    years = np.arange(t) / 365.25
    weekday = np.array([rules.weekday[d.weekday()] for d in days])
    season = festival_curve(days, rules)
    lift = np.array([rules.festival_lift.get(c, 0.5) for c in categories])

    mean = (
        base[:, None]
        * np.exp(trend[:, None] * years[None, :])
        * weekday[None, :]
        * (1.0 + lift[:, None] * season[None, :])
    )
    promo = rng.uniform(size=(n, t)) < rules.promo_chance
    mean = mean * np.where(promo, 1.0 + rng.uniform(*rules.promo_lift, size=(n, t)), 1.0)
    launched = rng.uniform(size=n) < rules.new_share
    # Launches fall between day 60 and 120 days before the end (closer in for short test runs).
    low = min(60, t // 4)
    launch_day = np.where(launched, rng.integers(low, max(low + 1, t - 120), size=n), 0)
    mean = mean * (np.arange(t)[None, :] >= launch_day[:, None])

    # Negative binomial counts with this mean: Poisson with a gamma-distributed rate.
    rate = rng.gamma(rules.dispersion, mean / rules.dispersion)
    units = rng.poisson(rate).astype(np.float64)
    hidden = {
        "rules": {**asdict(rules), "start": rules.start.isoformat()},
        "launch_day": launch_day.tolist(),
        "promotion_days": int(promo.sum()),
    }
    return units, days, hidden
