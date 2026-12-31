"""Daily sales series and their time split, 70/15/15 (AGENTS.md 9.1).

Two datasets, each split on its own calendar:
- `synthetic`: one series per catalogue product, from training/synthetic/sales.py (the shop).
- `retail`: the 300 best-selling products of UCI Online Retail II (data source row 4), a real
  shop's sales, as a check that the method is not only fitted to our own rules.
"""

import csv
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from numpy.typing import NDArray

from training.common.seeds import SEED
from training.recommender.data import load_catalogue
from training.synthetic.sales import SalesRules, generate

TRAIN, VALIDATION = 0.70, 0.15
RETAIL_CSV = Path(__file__).resolve().parents[4] / "data/raw/online_retail_ii/daily_units.csv"


@dataclass(frozen=True)
class Series:
    name: str
    y: NDArray[np.float64]  # products by days, units sold
    days: list[date]
    keys: list[str]  # product per row
    source: str

    @property
    def cuts(self) -> tuple[int, int]:
        """First validation day and first test day (column indexes)."""
        t = len(self.days)
        return int(t * TRAIN), int(t * (TRAIN + VALIDATION))


def synthetic(
    rules: SalesRules | None = None, seed: int = SEED
) -> tuple[Series, dict[str, object]]:
    items = load_catalogue(first=True)
    y, days, hidden = generate([i.category for i in items], rules or SalesRules(), seed)
    source = (
        "own catalogue (data sources 6 and 8) with synthetic daily sales from "
        "training/synthetic/sales.py (docs/ml/synthetic-sales.md)"
    )
    return Series("synthetic", y, days, [i.slug for i in items], source), hidden


def retail(path: Path = RETAIL_CSV) -> Series | None:
    """None if the file has not been made (`make forecast-data`)."""
    if not path.exists():
        return None
    units: dict[str, dict[date, float]] = defaultdict(dict)
    with path.open(newline="") as f:
        for row in csv.DictReader(f):
            units[row["stock_code"]][date.fromisoformat(row["date"])] = float(row["units"])
    first = min(min(d) for d in units.values())
    last = max(max(d) for d in units.values())
    days = [first + timedelta(days=i) for i in range((last - first).days + 1)]
    keys = sorted(units)
    y = np.array([[units[k].get(d, 0.0) for d in days] for k in keys])
    source = (
        "UCI Online Retail II (data source row 4, CC BY 4.0; Chen 2019): daily units of the 300 "
        "best-selling products, cancellations and non-product lines removed"
    )
    return Series("retail", y, days, keys, source)
