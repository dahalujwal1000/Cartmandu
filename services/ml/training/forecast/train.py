"""Train the demand forecaster: `make train` (never inside the API container, AGENTS.md 9.1).

Writes, under services/ml:
- artifacts/forecast-<version>-<datehash>.joblib and its .json metadata (git-ignored)
- reports/forecast/<run-id>.json: seasonal naive, Holt-Winters and the forest on the same
  windows, for the synthetic shop and for UCI Online Retail II (committed)
"""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from app.forecast import FEATURES, ForecastModel, Smoothing
from training.common.seeds import SEED, set_global_seed
from training.forecast import model
from training.forecast.baseline import seasonal_naive
from training.forecast.data import Series, retail, synthetic
from training.forecast.evaluate import HORIZON, Method, evaluate
from training.synthetic.sales import SalesRules

NAME = "forecast"
VERSION = "1.0.0"
ML_DIR = Path(__file__).resolve().parents[2]
SYNTHETIC_NOTE = "synthetic data: shows the method works, not real-world accuracy"
CHECK_SEEDS = (1, 2, 3, 4, 5)
METHODS = ("seasonal_naive", "holt_winters", "forest", "forest_corrected")


def _digest(obj: object) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:8]


def scaled(method: Method, factor: float) -> Method:
    def run(y: Any, points: list[int]) -> Any:
        return method(y, points) * factor

    return run


def naive_method(y: Any, points: list[int]) -> Any:
    return np.stack([seasonal_naive(y, o, HORIZON) for o in points])


def compare(series: Series, leaf_grid: tuple[int, ...]) -> dict[str, Any]:
    """Tune on validation, then all three methods on the test window. The forest is refitted on
    train + validation before the test, with the chosen settings."""
    val, test = series.cuts
    t = len(series.days)
    smoothing, smoothing_tried = model.tune_smoothing(series.y, (val, test))
    best, forest_tried = model.tune_forest(series.y, series.days, (val, test), leaf_grid)
    factor, corrected_val = model.correction(series.y, series.days, (val, test), best)
    forest = model.fit_forest(
        series.y, series.days, test, best["min_samples_leaf"], best["log_target"]
    )
    raw = model.forest_method(forest, series.days, best["log_target"])
    methods: dict[str, Method] = {
        "seasonal_naive": naive_method,
        "holt_winters": model.smoothing_method(smoothing),
        "forest": raw,
        "forest_corrected": scaled(raw, factor),
    }
    test_scores = {name: evaluate(m, series.y, (test, t)) for name, m in methods.items()}
    forest_val = float(min(r["validation_mae"] for r in forest_tried))
    val_scores: dict[str, Any] = {
        "seasonal_naive": evaluate(naive_method, series.y, (val, test)),
        "holt_winters": evaluate(model.smoothing_method(smoothing), series.y, (val, test)),
        "forest": {"mae": forest_val},
        "forest_corrected": corrected_val,
    }
    importance = dict(
        sorted(
            (
                (f, round(float(w), 4))
                for f, w in zip(FEATURES, forest.feature_importances_, strict=True)
            ),
            key=lambda kv: -kv[1],
        )[:8]
    )
    return {
        "source": series.source,
        "products": len(series.keys),
        "days": {
            "first": series.days[0].isoformat(),
            "last": series.days[-1].isoformat(),
            "validation_from": series.days[val].isoformat(),
            "test_from": series.days[test].isoformat(),
        },
        "split": "calendar days 70/15/15",
        "holt_winters": {
            "chosen": smoothing.__dict__,
            "damping": 0.9,
            "tried": len(smoothing_tried),
        },
        "forest": {
            "chosen": best,
            "tried": forest_tried,
            "correction": factor,
            "top_features": importance,
        },
        "validation": val_scores,
        "test": test_scores,
        # Restock quantities add forecasts up, so the served forecasts must be right on average:
        # the choice is between the two that are (Holt-Winters, and the forest once corrected).
        "served_choice": "forest_corrected"
        if corrected_val["mae"] <= val_scores["holt_winters"]["mae"]
        else "holt_winters",
    }


def seed_check(
    rules: SalesRules,
    chosen: dict[str, Any],
    smoothing: Smoothing,
    factor: float,
    seeds: tuple[int, ...],
) -> dict[str, Any]:
    """The three methods again on freshly generated sales for each seed, with the settings
    chosen above: mean and spread of test MAE, and how often each beat seasonal naive."""
    maes: dict[str, list[float]] = {m: [] for m in METHODS}
    for seed in seeds:
        s, _ = synthetic(rules, seed)
        _, test = s.cuts
        forest = model.fit_forest(
            s.y, s.days, test, chosen["min_samples_leaf"], chosen["log_target"]
        )
        window = (test, len(s.days))
        maes["seasonal_naive"].append(evaluate(naive_method, s.y, window)["mae"])
        maes["holt_winters"].append(evaluate(model.smoothing_method(smoothing), s.y, window)["mae"])
        raw = model.forest_method(forest, s.days, chosen["log_target"])
        maes["forest"].append(evaluate(raw, s.y, window)["mae"])
        maes["forest_corrected"].append(evaluate(scaled(raw, factor), s.y, window)["mae"])
    return {
        "seeds": list(seeds),
        "test_mae": {
            m: {"mean": round(float(np.mean(v)), 4), "sd": round(float(np.std(v, ddof=1)), 4)}
            for m, v in maes.items()
        },
        "better_than_naive": {
            m: sum(a < b for a, b in zip(maes[m], maes["seasonal_naive"], strict=True))
            for m in ("holt_winters", "forest", "forest_corrected")
        },
    }


def run(
    ml_dir: Path = ML_DIR,
    rules: SalesRules | None = None,
    leaf_grid: tuple[int, ...] = model.LEAF_GRID,
    check_seeds: tuple[int, ...] = CHECK_SEEDS,
    use_retail: bool = True,
) -> dict[str, Any]:
    """Train, evaluate and save. Arguments are for tests (a small, fast run); `make train` uses
    the defaults."""
    rules = rules or SalesRules()
    shop, _ = synthetic(rules)
    shop_result = compare(shop, leaf_grid)
    real = retail() if use_retail else None
    retail_result = compare(real, leaf_grid) if real is not None else None

    # The served model: whichever of Holt-Winters and the forest did better on the shop's
    # validation window, refitted on every day.
    chosen = shop_result["forest"]["chosen"]
    smoothing = Smoothing(**shop_result["holt_winters"]["chosen"])
    method = "forest" if shop_result["served_choice"] == "forest_corrected" else "smoothing"
    served = (
        ForecastModel(
            "forest",
            forest=model.fit_forest(
                shop.y, shop.days, len(shop.days), chosen["min_samples_leaf"], chosen["log_target"]
            ),
            log_target=chosen["log_target"],
            correction=shop_result["forest"]["correction"],
        )
        if method == "forest"
        else ForecastModel("smoothing", smoothing=smoothing)
    )

    results: dict[str, Any] = {
        "model": NAME,
        "version": VERSION,
        "seed": SEED,
        "label": SYNTHETIC_NOTE,
        "horizon_days": HORIZON,
        "evaluation": "forecasts from an origin every 7 days in the window, each for the next "
        "14 days from sales before the origin; MAE and RMSE in units per product-day",
        "synthetic": {**shop_result, "rules": {**rules.__dict__, "start": rules.start.isoformat()}},
        "retail": retail_result
        if retail_result is not None
        else "not run: make forecast-data first (UCI Online Retail II)",
        "served": {
            "method": method,
            "trained_on": "every day of the synthetic shop",
            "forecasts": "bias-corrected (forest_corrected)" if method == "forest" else "as is",
        },
        "seed_check": seed_check(
            rules, chosen, smoothing, shop_result["forest"]["correction"], check_seeds
        )
        if len(check_seeds) > 1
        else None,
    }
    run_id = f"{NAME}-{VERSION}-{_digest(results)}"
    results["run_id"] = run_id

    trained_at = datetime.now(UTC)
    stem = f"{NAME}-{VERSION}-{trained_at:%Y%m%d}{_digest(results)}"
    meta = {
        "name": NAME,
        "version": VERSION,
        "trained_at": trained_at.isoformat(timespec="seconds"),
        "run_id": run_id,
        "method": method,
        "test": shop_result["test"]["forest_corrected" if method == "forest" else "holt_winters"],
        "baseline_test": shop_result["test"]["seasonal_naive"],
        "label": SYNTHETIC_NOTE,
    }
    artifacts = ml_dir / "artifacts"
    artifacts.mkdir(parents=True, exist_ok=True)
    joblib.dump({**meta, "model": served}, artifacts / f"{stem}.joblib", compress=3)
    (artifacts / f"{stem}.json").write_text(json.dumps(meta, indent=2) + "\n")
    reports = ml_dir / "reports" / NAME
    reports.mkdir(parents=True, exist_ok=True)
    (reports / f"{run_id}.json").write_text(json.dumps(results, indent=2) + "\n")
    return {"artifact": f"{stem}.joblib", "report": f"reports/{NAME}/{run_id}.json", **results}


def main() -> None:
    set_global_seed()
    out = run()
    print(f"{NAME} {VERSION}: {out['artifact']}\nreport: {out['report']}")
    print(f"served: {out['served']['method']} ({out['served']['forecasts']})")
    for name in ("synthetic", "retail"):
        part = out[name]
        if isinstance(part, str):
            print(f"{name}: {part}")
            continue
        label = f" ({SYNTHETIC_NOTE})" if name == "synthetic" else " (real data)"
        print(f"{name} test{label}")
        print(f"  {'method':<16}{'MAE':>9}{'RMSE':>9}{'bias':>9}")
        for m in METHODS:
            s = part["test"][m]
            print(f"  {m:<16}{s['mae']:>9.3f}{s['rmse']:>9.3f}{s['bias']:>9.3f}")


if __name__ == "__main__":
    main()
