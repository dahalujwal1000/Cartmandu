"""The one evaluation both models go through, on the same splits (AGENTS.md 9.1).

The threshold that holds a review for an admin is the one with the best F1 on validation; the
test split is then scored once at that threshold.
"""

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score

from training.review_fraud.data import Split

Score = Callable[[Split], NDArray[np.float64]]


def _r(x: float) -> float:
    return round(float(x), 4)


def tune(y: NDArray[np.int64], scores: NDArray[np.float64]) -> float:
    precision, recall, thresholds = precision_recall_curve(y, scores)
    f1 = 2 * precision * recall / np.maximum(precision + recall, 1e-12)
    return float(thresholds[int(np.argmax(f1[:-1]))])


def metrics(
    y: NDArray[np.int64], scores: NDArray[np.float64], threshold: float
) -> dict[str, float]:
    flagged = scores >= threshold
    tp = int(np.sum(flagged & (y == 1)))
    precision = tp / max(1, int(flagged.sum()))
    recall = tp / max(1, int(y.sum()))
    return {
        "precision": _r(precision),
        "recall": _r(recall),
        "f1": _r(2 * precision * recall / max(precision + recall, 1e-12)),
        "pr_auc": _r(average_precision_score(y, scores)),
        "roc_auc": _r(roc_auc_score(y, scores)),
        "share_flagged": _r(flagged.mean()),
        "reviews": float(len(y)),
        "fake": float(y.sum()),
    }


def recall_by_kind(split: Split, scores: NDArray[np.float64], threshold: float) -> dict[str, Any]:
    """Which fakes it catches: careless or careful rings, praise or attacks."""
    out: dict[str, Any] = {}
    groups: dict[str, Sequence[bool]] = {
        "careless_promo": [r.kind == "promo" and not r.careful for r in split.raw],
        "careful_promo": [r.kind == "promo" and r.careful for r in split.raw],
        "careless_attack": [r.kind == "attack" and not r.careful for r in split.raw],
        "careful_attack": [r.kind == "attack" and r.careful for r in split.raw],
    }
    for name, mask in groups.items():
        m = np.array(mask)
        out[name] = {
            "reviews": int(m.sum()),
            "recall": _r((scores[m] >= threshold).mean()) if m.any() else None,
        }
    return out


def evaluate(score: Score, validation: Split, test: Split) -> tuple[float, dict[str, Any]]:
    val_scores, test_scores = score(validation), score(test)
    threshold = tune(validation.y, val_scores)
    return threshold, {
        "threshold": _r(threshold),
        "validation": metrics(validation.y, val_scores, threshold),
        "test": metrics(test.y, test_scores, threshold),
        "test_recall_by_kind": recall_by_kind(test, test_scores, threshold),
    }
