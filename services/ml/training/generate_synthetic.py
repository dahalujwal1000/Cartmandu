"""Write every synthetic dataset to CSV, for inspection (AGENTS.md 9.1).

Synthetic data: shows the method works, not real-world accuracy. Training does not read these
files: each model's `data.py` calls the same generators with the same seed, so the CSVs are
exactly what it trains on. Rules: docs/ml/synthetic-*.md.

    make synthetic   # or: uv run python -m training.generate_synthetic [out_dir]
"""

import csv
import sys
from collections.abc import Iterable, Sequence
from dataclasses import asdict
from pathlib import Path

from training.common.seeds import SEED
from training.recommender.data import load_catalogue
from training.review_fraud.data import listings
from training.synthetic import cod_orders, reviews, sales, shoppers

OUT = Path(__file__).resolve().parents[3] / "data" / "synthetic"


def _write(path: Path, header: Sequence[str], rows: Iterable[Sequence[object]]) -> int:
    count = 0
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        for row in rows:
            w.writerow(row)
            count += 1
    return count


def run(out: Path = OUT, seed: int = SEED) -> dict[str, int]:
    out.mkdir(parents=True, exist_ok=True)
    # Generated data stays out of git (AGENTS.md 9.4), wherever it is written.
    (out / ".gitignore").write_text("*\n", encoding="utf-8")
    items = load_catalogue()
    first = load_catalogue(first=True)  # what the review and forecast models are trained on
    written: dict[str, int] = {}

    orders = cod_orders.as_dicts(cod_orders.generate(seed=seed))
    written["cod_orders.csv"] = _write(
        out / "cod_orders.csv", list(orders[0]), ([o[k] for k in orders[0]] for o in orders)
    )

    products = [shoppers.Product(i.slug, i.group, i.brand, i.price_npr) for i in items]
    events, _ = shoppers.generate(products, shoppers.ShopperRules(), seed)
    written["shopper_events.csv"] = _write(
        out / "shopper_events.csv",
        ["shopper", "day", "product", "kind", "rating"],
        (
            [e.shopper, round(e.day, 4), products[e.item].slug, e.kind, e.rating or ""]
            for e in events
        ),
    )

    raw, _ = reviews.generate(listings(first), reviews.ReviewRules(), seed)
    fields = [k for k in asdict(raw[0]) if k != "recent_texts"]
    written["reviews.csv"] = _write(
        out / "reviews.csv", fields, ([asdict(r)[k] for k in fields] for r in raw)
    )

    units, days, _ = sales.generate([i.category for i in first], sales.SalesRules(), seed)
    written["daily_sales.csv"] = _write(
        out / "daily_sales.csv",
        ["product", "day", "units"],
        (
            [item.slug, day.isoformat(), int(units[p, d])]
            for p, item in enumerate(first)
            for d, day in enumerate(days)
        ),
    )
    return written


def main(argv: list[str]) -> None:
    out = Path(argv[0]) if argv else OUT
    for name, rows in run(out).items():
        print(f"{out / name}: {rows:,} rows")
    print("synthetic data: shows the method works, not real-world accuracy")


if __name__ == "__main__":
    main(sys.argv[1:])
