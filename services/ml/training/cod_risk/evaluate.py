"""Thresholds and metrics, the same code for the baseline and the model (AGENTS.md 9.1).

Thresholds are learned from validation scores under two written policy goals (not guessed
numbers, AGENTS.md 9.2):

- medium (COD with a delivery code) catches risky orders: the score that maximises F2 on
  validation, because a code at the door is cheap friction and a missed risky order is not;
- high (deposit) only where that order's own refusal is at least as likely as not: scores are
  calibrated on validation (isotonic regression: the observed refusal rate at each score) and
  `high` is the lowest score whose calibrated rate reaches DEPOSIT_MIN_PROBABILITY, with at least
  DEPOSIT_MIN_SUPPORT validation orders at or above it so a handful of orders cannot set it.
  (Requiring the rate over *all* orders above the cut-off would let the riskiest few carry many
  one-in-five orders into the deposit band.)
"""

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    fbeta_score,
    precision_score,
    recall_score,
    roc_auc_score,
)

FLAG_BETA = 2.0
DEPOSIT_MIN_PROBABILITY = 0.5
DEPOSIT_MIN_SUPPORT = 30
NEVER = 1.01  # a "high" threshold no score reaches: no deposits at all

Scores = NDArray[np.float64]
Labels = NDArray[np.int64]
ScoreFn = Callable[[NDArray[np.float64]], Scores]


@dataclass(frozen=True)
class Thresholds:
    medium: float
    high: float


def _candidates(scores: Scores) -> Scores:
    return np.unique(np.round(scores, 4))


def tune(scores: Scores, labels: Labels) -> Thresholds:
    cands = _candidates(scores)
    f2 = [fbeta_score(labels, scores >= t, beta=FLAG_BETA, zero_division=0) for t in cands]
    medium = float(cands[int(np.argmax(f2))])
    calibrated = IsotonicRegression(out_of_bounds="clip").fit(scores, labels).predict(cands)
    high = NEVER
    for t, rate in zip(cands, calibrated, strict=True):
        if t <= medium or rate < DEPOSIT_MIN_PROBABILITY:
            continue
        if (scores >= t).sum() >= DEPOSIT_MIN_SUPPORT:
            high = float(t)
        break
    return Thresholds(medium=medium, high=high)


def _r(value: object) -> float:
    return round(float(value), 4)  # type: ignore[arg-type]  # numpy scalars


def metrics(scores: Scores, labels: Labels, th: Thresholds) -> dict[str, float]:
    flagged = scores >= th.medium
    deposit = scores >= th.high
    return {
        "orders": float(len(labels)),
        "risky_share": _r(labels.mean()),
        "roc_auc": _r(roc_auc_score(labels, scores)),
        "pr_auc": _r(average_precision_score(labels, scores)),
        "brier": _r(brier_score_loss(labels, scores)),
        # Risky orders caught by medium or high: the headline recall.
        "flag_recall": _r(recall_score(labels, flagged, zero_division=0)),
        "flag_precision": _r(precision_score(labels, flagged, zero_division=0)),
        "flag_f1": _r(fbeta_score(labels, flagged, beta=1.0, zero_division=0)),
        "deposit_precision": _r(precision_score(labels, deposit, zero_division=0)),
        "deposit_recall": _r(recall_score(labels, deposit, zero_division=0)),
        "share_low": _r((~flagged).mean()),
        "share_medium": _r((flagged & ~deposit).mean()),
        "share_high": _r(deposit.mean()),
    }


def evaluate(
    score: ScoreFn,
    validation: tuple[NDArray[np.float64], Labels],
    test: tuple[NDArray[np.float64], Labels],
) -> tuple[Thresholds, dict[str, dict[str, float]]]:
    """Tune on validation, then measure both splits with those thresholds."""
    val_scores = score(validation[0])
    th = tune(val_scores, validation[1])
    return th, {
        "validation": metrics(val_scores, validation[1], th),
        "test": metrics(score(test[0]), test[1], th),
    }
