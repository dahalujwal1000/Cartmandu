"""Train the COD risk scorer: `make train` (never inside the API container, AGENTS.md 9.1).

Writes, under services/ml:
- artifacts/cod_risk-<version>-<datehash>.joblib and its .json metadata (git-ignored)
- reports/cod_risk/<run-id>.json: baseline and model on the same splits (committed)

The run id is a hash of the results, so the same data and seed give the same report file.
"""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from numpy.typing import NDArray

from app.cod_risk import FEATURES, CodRiskFeatures, contributions, to_row, top_reasons
from training.cod_risk import baseline, model
from training.cod_risk.data import Dataset, Split, load
from training.cod_risk.evaluate import evaluate
from training.common.seeds import SEED, set_global_seed

NAME = "cod_risk"
VERSION = "1.0.0"
ML_DIR = Path(__file__).resolve().parents[2]
SYNTHETIC_NOTE = "synthetic data: shows the method works, not real-world accuracy"


def reference_profile(train: Split) -> list[float]:
    """A typical trusted order, the point explanations are measured from (AGENTS.md 9.4).

    Typical (training median) value, size and account age; the low-risk value of each warning
    sign: local delivery, an account with a verified phone, no failures, a complete address,
    daytime. A reason is shown when moving that one feature back to this profile lowers the score.
    """
    col = {name: train.x[:, i] for i, name in enumerate(FEATURES)}
    accounts = col["is_guest"] == 0
    typical = CodRiskFeatures(
        order_value_paisa=round(float(np.expm1(np.median(col["log_order_value"]))) * 100),
        item_count=int(np.median(col["item_count"])),
        zone="local",
        account_age_days=int(np.median(col["account_age_days"][accounts])),
        is_guest=False,
        phone_verified=True,
        prior_completed=int(np.median(col["prior_completed"][accounts])),
        prior_failed=0,
        address_flags=0,
        night_order=False,
    )
    return to_row(typical)


def _score(m: Any) -> Any:
    return lambda x: m.predict_proba(x)[:, 1]


def _examples(forest: Any, reference: list[float], data: Dataset) -> list[dict[str, Any]]:
    """Reasons for the riskiest, a middle and the safest test orders: do explanations make sense?"""
    scores = forest.predict_proba(data.test.x)[:, 1]
    order = np.argsort(scores)
    out = []
    for i in (*order[-3:][::-1], order[len(order) // 2], order[0]):
        contribs = contributions(
            lambda rows: list(forest.predict_proba(rows)[:, 1]), data.test_features[i], reference
        )
        out.append(
            {
                "score": round(float(scores[i]), 4),
                "risky": bool(data.test.y[i]),
                "reasons": [code for code, _ in top_reasons(contribs)],
            }
        )
    return out


# Other data seeds for the robustness check: one dataset can flatter either model.
CHECK_SEEDS = (1, 2, 3, 4, 5)
CHECK_METRICS = ("roc_auc", "pr_auc", "flag_recall", "flag_f1", "deposit_precision", "share_high")


def seed_check(
    rules: Any, params: dict[str, Any], trees: int, seeds: tuple[int, ...]
) -> dict[str, Any]:
    """Both models again on freshly generated data for each seed (the forest keeps the depth and
    leaf size chosen above): mean and spread of the test metrics."""
    runs: dict[str, list[dict[str, float]]] = {"baseline": [], "random_forest": []}
    for seed in seeds:
        data = load(rules, seed)
        val, test = (data.validation.x, data.validation.y), (data.test.x, data.test.y)
        grid: dict[str, tuple[int | None, ...]] = {k: (v,) for k, v in params.items()}
        forest, _ = model.fit(data.train, data.validation, grid, trees)
        for name, fitted in (("baseline", baseline.fit(data.train)), ("random_forest", forest)):
            runs[name].append(evaluate(_score(fitted), val, test)[1]["test"])
    summary: dict[str, Any] = {"seeds": list(seeds)}
    for name, metrics_list in runs.items():
        summary[name] = {
            key: {
                "mean": round(float(np.mean([m[key] for m in metrics_list])), 4),
                "sd": round(float(np.std([m[key] for m in metrics_list], ddof=1)), 4),
            }
            for key in CHECK_METRICS
        }
    forest_wins = {
        key: sum(
            f[key] > b[key] for f, b in zip(runs["random_forest"], runs["baseline"], strict=True)
        )
        for key in CHECK_METRICS
        if key != "share_high"
    }
    summary["forest_better_in"] = forest_wins
    return summary


def _digest(obj: object) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:8]


def run(
    data: Dataset | None = None,
    ml_dir: Path = ML_DIR,
    grid: dict[str, tuple[int | None, ...]] = model.GRID,
    trees: int = model.TREES,
    check_seeds: tuple[int, ...] = CHECK_SEEDS,
) -> dict[str, Any]:
    """Train, evaluate and save. Arguments are for tests (a small, fast run); `make train` uses
    the defaults."""
    data = data if data is not None else load()
    val: tuple[NDArray[np.float64], NDArray[np.int64]] = (data.validation.x, data.validation.y)
    test = (data.test.x, data.test.y)

    lr = baseline.fit(data.train)
    lr_th, lr_metrics = evaluate(_score(lr), val, test)
    forest, search = model.fit(data.train, data.validation, grid, trees)
    chosen: dict[str, Any] = dict(search["chosen"])  # type: ignore[call-overload]
    rf_th, rf_metrics = evaluate(_score(forest), val, test)
    reference = reference_profile(data.train)
    importances = sorted(
        zip(FEATURES, forest.feature_importances_, strict=True), key=lambda p: -p[1]
    )

    results: dict[str, Any] = {
        "model": NAME,
        "version": VERSION,
        "seed": SEED,
        "label": SYNTHETIC_NOTE,
        "data": {
            "source": "training/synthetic/cod_orders.py (docs/ml/synthetic-cod-orders.md)",
            "rules": data.rules.__dict__,
            "split": "time-ordered 70/15/15",
            "rows": {
                "train": len(data.train.y),
                "validation": len(data.validation.y),
                "test": len(data.test.y),
            },
        },
        "features": list(FEATURES),
        "baseline": {
            "method": "standardised logistic regression",
            "thresholds": lr_th.__dict__,
            **lr_metrics,
        },
        "random_forest": {
            "method": "random forest",
            "search": search,
            "thresholds": rf_th.__dict__,
            "feature_importance": {n: round(float(v), 4) for n, v in importances},
            **rf_metrics,
        },
        "seed_check": seed_check(data.rules, chosen, trees, check_seeds)
        if len(check_seeds) > 1
        else None,
        "reference_profile": dict(zip(FEATURES, [round(v, 4) for v in reference], strict=True)),
        "example_explanations": _examples(forest, reference, data),
    }
    run_id = f"{NAME}-{VERSION}-{_digest(results)}"
    results["run_id"] = run_id

    trained_at = datetime.now(UTC)
    stem = f"{NAME}-{VERSION}-{trained_at:%Y%m%d}{_digest(results)}"
    artifacts = ml_dir / "artifacts"
    meta = {
        "name": NAME,
        "version": VERSION,
        "trained_at": trained_at.isoformat(timespec="seconds"),
        "run_id": run_id,
        "features": list(FEATURES),
        "thresholds": rf_th.__dict__,
        "reference": reference,
        "test": rf_metrics["test"],
        "baseline_test": lr_metrics["test"],
        "label": SYNTHETIC_NOTE,
    }
    joblib.dump({**meta, "model": forest}, artifacts / f"{stem}.joblib", compress=3)
    (artifacts / f"{stem}.json").write_text(json.dumps(meta, indent=2) + "\n")
    reports = ml_dir / "reports" / NAME
    reports.mkdir(parents=True, exist_ok=True)
    (reports / f"{run_id}.json").write_text(json.dumps(results, indent=2) + "\n")
    return {"artifact": f"{stem}.joblib", "report": f"reports/{NAME}/{run_id}.json", **results}


def main() -> None:
    set_global_seed()
    out = run()
    b, m = out["baseline"]["test"], out["random_forest"]["test"]
    print(f"{NAME} {VERSION}: {out['artifact']}\nreport: {out['report']}\n({SYNTHETIC_NOTE})")
    print(f"{'test split':<18}{'baseline':>10}{'forest':>10}")
    for key in (
        "roc_auc",
        "pr_auc",
        "flag_recall",
        "flag_precision",
        "flag_f1",
        "deposit_precision",
        "share_low",
        "share_medium",
        "share_high",
    ):
        print(f"{key:<18}{b[key]:>10.3f}{m[key]:>10.3f}")


if __name__ == "__main__":
    main()
