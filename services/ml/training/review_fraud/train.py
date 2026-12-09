"""Train the fake-review detector: `make train` (never inside the API container, AGENTS.md 9.1).

Writes, under services/ml:
- artifacts/review_fraud-<version>-<datehash>.joblib and its .json metadata (git-ignored)
- reports/review_fraud/<run-id>.json: baseline and detector on the same splits (committed)
"""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from app.review_fraud import BEHAVIOUR, FLAGS, ReviewFraudModel
from training.common.seeds import SEED, set_global_seed
from training.review_fraud import baseline, model
from training.review_fraud.data import Dataset, Split, load
from training.review_fraud.evaluate import evaluate

NAME = "review_fraud"
VERSION = "1.0.0"
ML_DIR = Path(__file__).resolve().parents[2]
SYNTHETIC_NOTE = "synthetic data: shows the method works, not real-world accuracy"
CHECK_SEEDS = (1, 2, 3, 4, 5)
CHECK_METRICS = ("precision", "recall", "f1", "pr_auc")


def _digest(obj: object) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:8]


def _text_scores(fitted: Any) -> Any:
    return lambda split: fitted.predict_proba([f.text for f in split.facts])[:, 1]


def _detector_scores(detector: ReviewFraudModel) -> Any:
    def scores(split: Split) -> Any:
        return detector.score(split.facts)

    return scores


def seed_check(rules: Any, c: float, seeds: tuple[int, ...]) -> dict[str, Any]:
    """Both models again on freshly generated reviews for each seed (the detector keeps the C
    chosen above): mean and spread of the test metrics."""
    runs: dict[str, list[dict[str, float]]] = {"baseline": [], "detector": []}
    for seed in seeds:
        data = load(rules, seed)
        lr = baseline.fit(data.train)
        detector, _ = model.fit(data.train, data.validation, (c,))
        runs["baseline"].append(evaluate(_text_scores(lr), data.validation, data.test)[1]["test"])
        runs["detector"].append(
            evaluate(_detector_scores(detector), data.validation, data.test)[1]["test"]
        )
    summary: dict[str, Any] = {"seeds": list(seeds)}
    for name, metrics_list in runs.items():
        summary[name] = {
            key: {
                "mean": round(float(np.mean([m[key] for m in metrics_list])), 4),
                "sd": round(float(np.std([m[key] for m in metrics_list], ddof=1)), 4),
            }
            for key in CHECK_METRICS
        }
    summary["detector_better_in"] = {
        key: sum(d[key] > b[key] for d, b in zip(runs["detector"], runs["baseline"], strict=True))
        for key in CHECK_METRICS
    }
    return summary


def _examples(detector: ReviewFraudModel, test: Split) -> list[dict[str, Any]]:
    """Flags for the three highest-scoring test reviews and the highest-scoring genuine one."""
    scores = detector.score(test.facts)
    order = [int(i) for i in np.argsort(-scores)]
    genuine = next(i for i in order if test.y[i] == 0)
    out = []
    for i in (*order[:3], genuine):
        scored = detector.explain(test.facts[i])
        out.append(
            {
                "score": round(scored.score, 4),
                "fake": bool(test.y[i]),
                "kind": test.raw[i].kind,
                "flags": scored.flags,
                "text": test.facts[i].text[:160],
            }
        )
    return out


def run(
    data: Dataset | None = None,
    ml_dir: Path = ML_DIR,
    c_grid: tuple[float, ...] = model.C_GRID,
    check_seeds: tuple[int, ...] = CHECK_SEEDS,
) -> dict[str, Any]:
    """Train, evaluate and save. Arguments are for tests (a small, fast run); `make train` uses
    the defaults."""
    data = data if data is not None else load()
    lr = baseline.fit(data.train)
    _, lr_metrics = evaluate(_text_scores(lr), data.validation, data.test)
    detector, search = model.fit(data.train, data.validation, c_grid)
    threshold, det_metrics = evaluate(lambda s: detector.score(s.facts), data.validation, data.test)
    detector.threshold = threshold
    weights = {
        n: round(float(w), 4) for n, w in zip(BEHAVIOUR, detector.behaviour_coef, strict=True)
    }

    def counts(split: Split) -> dict[str, int]:
        return {"reviews": len(split.y), "fake": int(split.y.sum())}

    results: dict[str, Any] = {
        "model": NAME,
        "version": VERSION,
        "seed": SEED,
        "label": SYNTHETIC_NOTE,
        "data": {
            "source": "own catalogue (data sources 6 and 8) with synthetic reviews from "
            "training/synthetic/reviews.py (docs/ml/synthetic-reviews.md); the public corpus "
            "(data source 3) could not be used",
            "rules": data.rules.__dict__,
            "split": "posting time 70/15/15",
            "rows": {
                "train": counts(data.train),
                "validation": counts(data.validation),
                "test": counts(data.test),
            },
        },
        "baseline": {"method": "TF-IDF words + logistic regression", **lr_metrics},
        "detector": {
            "method": "TF-IDF words + reviewer behaviour, one logistic regression",
            "search": search,
            "behaviour_weights": weights,
            **det_metrics,
        },
        "seed_check": seed_check(data.rules, search["chosen"]["C"], check_seeds)
        if len(check_seeds) > 1
        else None,
        "flags": dict(FLAGS),
        "example_flags": _examples(detector, data.test),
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
        "threshold": round(threshold, 4),
        "test": det_metrics["test"],
        "baseline_test": lr_metrics["test"],
        "label": SYNTHETIC_NOTE,
    }
    artifacts = ml_dir / "artifacts"
    joblib.dump({**meta, "model": detector}, artifacts / f"{stem}.joblib", compress=3)
    (artifacts / f"{stem}.json").write_text(json.dumps(meta, indent=2) + "\n")
    reports = ml_dir / "reports" / NAME
    reports.mkdir(parents=True, exist_ok=True)
    (reports / f"{run_id}.json").write_text(json.dumps(results, indent=2) + "\n")
    return {"artifact": f"{stem}.joblib", "report": f"reports/{NAME}/{run_id}.json", **results}


def main() -> None:
    set_global_seed()
    out = run()
    b, d = out["baseline"]["test"], out["detector"]["test"]
    print(f"{NAME} {VERSION}: {out['artifact']}\nreport: {out['report']}\n({SYNTHETIC_NOTE})")
    print(f"{'test split':<16}{'baseline':>10}{'detector':>10}")
    for key in ("precision", "recall", "f1", "pr_auc", "roc_auc", "share_flagged"):
        print(f"{key:<16}{b[key]:>10.3f}{d[key]:>10.3f}")


if __name__ == "__main__":
    main()
