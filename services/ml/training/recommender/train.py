"""Train the hybrid recommender: `make train` (never inside the API container, AGENTS.md 9.1).

Writes, under services/ml:
- artifacts/recommender-<version>-<datehash>.joblib and its .json metadata (git-ignored)
- reports/recommender/<run-id>.json: baselines and models on the same cases (committed)

Tuning uses the first 70% of events as history and the next 15% as the window to predict. The
test results then use the first 85% as history and the last 15% as the window, with the settings
chosen on validation. The served model learns from every event.
"""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from app.recommender import Hybrid
from training.common.seeds import SEED, set_global_seed
from training.recommender import baseline, model
from training.recommender.data import Dataset, load, text_of
from training.recommender.evaluate import (
    Case,
    K,
    Ranker,
    cases,
    ranking_metrics,
    ratings,
    rmse,
)

NAME = "recommender"
VERSION = "1.0.0"
ML_DIR = Path(__file__).resolve().parents[2]
SYNTHETIC_NOTE = "synthetic data: shows the method works, not real-world accuracy"
DAMPINGS = (0.0, 1.0, 3.0, 10.0)
CHECK_SEEDS = (1, 2, 3, 4, 5)
CHECK_METRICS = ("precision", "recall", "ndcg")


def _digest(obj: object) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:8]


def new_item_recall(ranker: Ranker, evaluated: list[Case], new: set[int]) -> float:
    """Recall@10 counting only products nobody touched in the history: can the model find a
    product the moment it goes on sale? Behaviour alone cannot; text can."""
    found = []
    for case in evaluated:
        truth = case.truth & new
        if truth:
            ranked = set(ranker.rank(case.history, K))
            found.append(len(ranked & truth) / len(truth))
    return round(float(np.mean(found)), 4) if found else 0.0


def _rankers(
    data: Dataset, history: list[Any], content: Any, alpha: float, shrink: float
) -> dict[str, Any]:
    slugs = [i.slug for i in data.items]
    pop = baseline.popularity(history, len(slugs))
    together = model.together_similarity(history, len(slugs), shrink)
    return {
        "popular": baseline.Popular(pop),
        "popular_in_subcategory": baseline.PopularInGroup(pop, [i.group for i in data.items]),
        "text_only": Hybrid(slugs, content, together, 0.0),
        "behaviour_only": Hybrid(slugs, content, together, 1.0),
        "hybrid": Hybrid(slugs, content, together, alpha),
    }


def seed_check(
    items: Any, rules: Any, content: Any, alpha: float, shrink: float, seeds: tuple[int, ...]
) -> dict[str, Any]:
    """The fallback, behaviour alone and the hybrid (with the settings chosen above) on freshly
    generated shoppers for each seed: one dataset can flatter any of them."""
    runs: dict[str, list[dict[str, float]]] = {
        "popular_in_subcategory": [],
        "behaviour_only": [],
        "hybrid": [],
    }
    for seed in seeds:
        data = load(rules, seed, items)
        history = data.train + data.validation
        rankers = _rankers(data, history, content, alpha, shrink)
        test_cases = cases(history, data.test)
        for name in runs:
            runs[name].append(ranking_metrics(rankers[name], test_cases))
    summary: dict[str, Any] = {"seeds": list(seeds)}
    for name, metrics_list in runs.items():
        summary[name] = {
            key: {
                "mean": round(float(np.mean([m[key] for m in metrics_list])), 4),
                "sd": round(float(np.std([m[key] for m in metrics_list], ddof=1)), 4),
            }
            for key in CHECK_METRICS
        }
    for other in ("popular_in_subcategory", "behaviour_only"):
        summary[f"hybrid_better_than_{other}_in"] = {
            key: sum(h[key] > o[key] for h, o in zip(runs["hybrid"], runs[other], strict=True))
            for key in CHECK_METRICS
        }
    return summary


def _examples(served: Hybrid, data: Dataset, test_cases: list[Case]) -> list[dict[str, Any]]:
    """What three test shoppers would be shown, with reasons: do the reasons make sense?"""
    slugs = served.slugs
    out = []
    for case in test_cases[:: max(1, len(test_cases) // 3)][:3]:
        top = sorted(case.history, key=lambda i: -case.history[i])[:3]
        out.append(
            {
                "history": [slugs[i] for i in top],
                "recommended": [
                    {"slug": slugs[r.item], "reason": r.reason, "because": slugs[r.because]}
                    for r in served.recommend(case.history, 5)
                ],
            }
        )
    return out


def run(
    data: Dataset | None = None,
    ml_dir: Path = ML_DIR,
    alphas: tuple[float, ...] = model.ALPHAS,
    shrinks: tuple[float, ...] = model.SHRINKS,
    check_seeds: tuple[int, ...] = CHECK_SEEDS,
) -> dict[str, Any]:
    """Train, evaluate and save. Arguments are for tests (a small, fast run); `make train` uses
    the defaults."""
    data = data if data is not None else load()
    slugs = [i.slug for i in data.items]
    content = model.content_similarity([text_of(i) for i in data.items])

    # Validation: tune alpha and shrink, and the star-rating damping.
    val_cases = cases(data.train, data.validation)
    _, search = model.fit(slugs, content, data.train, val_cases, alphas, shrinks)
    alpha, shrink = search["chosen"]["alpha"], search["chosen"]["shrink"]
    val_pop = baseline.popularity(data.train, len(slugs))
    validation = {
        "popular": ranking_metrics(baseline.Popular(val_pop), val_cases),
        "popular_in_subcategory": ranking_metrics(
            baseline.PopularInGroup(val_pop, [i.group for i in data.items]), val_cases
        ),
    }
    train_r, val_r = ratings(data.train), ratings(data.validation)
    val_together = model.together_similarity(data.train, len(slugs), shrink)
    val_biases = baseline.Biases(train_r)
    damping_rmse = {
        d: rmse(model.ItemNeighbours(val_biases, val_together, train_r, damping=d).predict, val_r)
        for d in DAMPINGS
    }
    damping = min(DAMPINGS, key=lambda d: damping_rmse[d])

    # Test: history is train + validation, settings as chosen.
    history = data.train + data.validation
    test_cases = cases(history, data.test)
    rankers = _rankers(data, history, content, alpha, shrink)
    test = {name: ranking_metrics(r, test_cases) for name, r in rankers.items()}
    seen_before = {e.item for e in history}
    new = set(range(len(slugs))) - seen_before
    new_recall = {name: new_item_recall(r, test_cases, new) for name, r in rankers.items()}
    hist_r, test_r = ratings(history), ratings(data.test)
    biases = baseline.Biases(hist_r)
    neighbours = model.ItemNeighbours(biases, rankers["hybrid"].together, hist_r, damping=damping)
    stars = {
        "bias_baseline": rmse(biases.predict, test_r),
        "item_neighbours": rmse(neighbours.predict, test_r),
    }

    # The served model: every event.
    every = history + data.test
    served = Hybrid(slugs, content, model.together_similarity(every, len(slugs), shrink), alpha)

    results: dict[str, Any] = {
        "model": NAME,
        "version": VERSION,
        "seed": SEED,
        "label": SYNTHETIC_NOTE,
        "k": K,
        "data": {
            "products": len(slugs),
            "source": "own catalogue (data sources 6 and 8) with synthetic shoppers from "
            "training/synthetic/shoppers.py (docs/ml/synthetic-shoppers.md)",
            "rules": {k: v for k, v in data.rules.__dict__.items() if k != "complements"},
            "complement_pairs": sum(len(v) for v in data.rules.complements.values()),
            "split": "event time 70/15/15",
            "cutoff_days": [round(c, 2) for c in data.cutoffs],
            "events": {
                "train": len(data.train),
                "validation": len(data.validation),
                "test": len(data.test),
            },
            "shoppers_evaluated": {"validation": len(val_cases), "test": len(test_cases)},
            "products_new_in_test": len(new),
            "star_ratings": {"history": len(hist_r), "test": len(test_r)},
        },
        "validation": {**validation, "search": search, "damping_rmse": damping_rmse},
        "test": test,
        "new_product_recall": new_recall,
        "star_rmse": {**stars, "damping": damping},
        "seed_check": seed_check(data.items, data.rules, content, alpha, shrink, check_seeds)
        if len(check_seeds) > 1
        else None,
        "example_recommendations": _examples(served, data, test_cases),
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
        "alpha": alpha,
        "shrink": shrink,
        "products": len(slugs),
        "test": test["hybrid"],
        "baseline_test": test["popular"],  # the AGENTS.md baseline: plain popularity
        "label": SYNTHETIC_NOTE,
    }
    artifacts = ml_dir / "artifacts"
    joblib.dump({**meta, "model": served}, artifacts / f"{stem}.joblib", compress=3)
    (artifacts / f"{stem}.json").write_text(json.dumps(meta, indent=2) + "\n")
    reports = ml_dir / "reports" / NAME
    reports.mkdir(parents=True, exist_ok=True)
    (reports / f"{run_id}.json").write_text(json.dumps(results, indent=2) + "\n")
    return {"artifact": f"{stem}.joblib", "report": f"reports/{NAME}/{run_id}.json", **results}


def main() -> None:
    set_global_seed()
    out = run()
    print(f"{NAME} {VERSION}: {out['artifact']}\nreport: {out['report']}\n({SYNTHETIC_NOTE})")
    print(f"{'test split @10':<24}{'precision':>10}{'recall':>10}{'ndcg':>10}{'new recall':>12}")
    for name, m in out["test"].items():
        new = out["new_product_recall"][name]
        print(
            f"{name:<24}{m['precision']:>10.4f}{m['recall']:>10.4f}{m['ndcg']:>10.4f}{new:>12.4f}"
        )
    s = out["star_rmse"]
    print(f"star RMSE: bias baseline {s['bias_baseline']:.4f}, ", end="")
    print(f"item neighbours {s['item_neighbours']:.4f}")


if __name__ == "__main__":
    main()
