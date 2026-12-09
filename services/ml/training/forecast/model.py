"""Holt-Winters weights and the forest's settings, chosen on validation MAE."""

import itertools
from datetime import date, timedelta
from typing import Any

import numpy as np
from numpy.typing import NDArray
from sklearn.ensemble import RandomForestRegressor

from app.forecast import (
    CONTEXT,
    Smoothing,
    features,
    forest_forecast,
    scale_of,
    smoothing_forecast,
    smoothing_states,
    to_target,
)
from training.common.seeds import SEED
from training.forecast.evaluate import HORIZON, Method, actuals, metrics, origins

ALPHAS = (0.005, 0.01, 0.02, 0.05, 0.1, 0.2)
BETAS = (0.0, 0.01, 0.05)
GAMMAS = (0.02, 0.05, 0.1, 0.2)
LEAF_GRID = (20, 50, 100)
TARGETS = (False, True)  # learn the ratio to the scale, or its logarithm
TREES = 100
MAX_ROWS = 150_000


def smoothing_method(p: Smoothing) -> Method:
    def run(y: NDArray[np.float64], points: list[int]) -> NDArray[np.float64]:
        states = smoothing_states(y, p, points)
        return np.stack([smoothing_forecast(states[o], o, HORIZON) for o in points])

    return run


def tune_smoothing(
    y: NDArray[np.float64], window: tuple[int, int]
) -> tuple[Smoothing, list[dict[str, Any]]]:
    points = origins(*window)
    truth = actuals(y, points)
    tried = []
    for a, b, g in itertools.product(ALPHAS, BETAS, GAMMAS):
        p = Smoothing(a, b, g)
        tried.append(
            {
                "alpha": a,
                "beta": b,
                "gamma": g,
                "validation_mae": metrics(truth, smoothing_method(p)(y, points))["mae"],
            }
        )
    best = min(tried, key=lambda r: r["validation_mae"])
    return Smoothing(best["alpha"], best["beta"], best["gamma"]), tried


def training_rows(
    y: NDArray[np.float64], days: list[date], end: int, log: bool, seed: int = SEED
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Features and targets for forecasting from every origin before `end` (with a full context
    and some sales in it) every day ahead whose target is also before `end`, sampled down to
    MAX_ROWS."""
    rng = np.random.default_rng(seed)
    pairs = [(o, a) for o in range(CONTEXT, end) for a in range(HORIZON) if o + a < end]
    if len(pairs) * y.shape[0] > MAX_ROWS * 3:  # sample origins first to keep memory small
        keep = rng.choice(len(pairs), max(1, MAX_ROWS * 3 // y.shape[0]), replace=False)
        pairs = [pairs[i] for i in sorted(keep)]
    xs, ts = [], []
    for o, a in pairs:
        hist = y[:, o - CONTEXT : o]
        scale = scale_of(hist)
        ok = scale > 0
        if ok.any():
            xs.append(features(hist[ok], days[o], a))
            ts.append(to_target(y[ok, o + a], scale[ok], log))
    x, t = np.vstack(xs), np.concatenate(ts)
    if len(t) > MAX_ROWS:
        pick = rng.choice(len(t), MAX_ROWS, replace=False)
        x, t = x[pick], t[pick]
    return x, t


def fit_forest(
    y: NDArray[np.float64], days: list[date], end: int, leaf: int, log: bool
) -> RandomForestRegressor:
    x, t = training_rows(y, days, end, log)
    forest = RandomForestRegressor(
        n_estimators=TREES,
        min_samples_leaf=leaf,
        max_features=0.5,
        max_samples=0.5,
        n_jobs=-1,
        random_state=SEED,
    )
    forest.fit(x, t)
    return forest


def forest_method(forest: Any, days: list[date], log: bool) -> Method:
    def run(y: NDArray[np.float64], points: list[int]) -> NDArray[np.float64]:
        return np.stack(
            [forest_forecast(forest, y[:, o - CONTEXT : o], days[o], HORIZON, log) for o in points]
        )

    return run


def correction(
    y: NDArray[np.float64], days: list[date], window: tuple[int, int], chosen: dict[str, Any]
) -> tuple[float, dict[str, float]]:
    """Total actual units over total forecast units on the validation window, for the forest
    fitted on the training window (multiplying by it makes the forecasts right on average), and
    the corrected forecasts' validation metrics (optimistic: the factor was learned there)."""
    forest = fit_forest(y, days, window[0], chosen["min_samples_leaf"], chosen["log_target"])
    points = origins(*window)
    pred = forest_method(forest, days, chosen["log_target"])(y, points)
    truth = actuals(y, points)
    total = float(pred.sum())
    factor = round(float(truth.sum()) / total, 4) if total > 0 else 1.0
    return factor, metrics(truth, pred * factor)


def tune_forest(
    y: NDArray[np.float64],
    days: list[date],
    window: tuple[int, int],
    leaf_grid: tuple[int, ...] = LEAF_GRID,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    points = origins(*window)
    truth = actuals(y, points)
    tried = []
    for log, leaf in itertools.product(TARGETS, leaf_grid):
        forest = fit_forest(y, days, window[0], leaf, log)
        mae = metrics(truth, forest_method(forest, days, log)(y, points))["mae"]
        tried.append({"log_target": log, "min_samples_leaf": leaf, "validation_mae": mae})
    best = min(tried, key=lambda r: r["validation_mae"])
    return {"log_target": best["log_target"], "min_samples_leaf": best["min_samples_leaf"]}, tried


def first_days(days: list[date], points: list[int]) -> list[date]:
    return [days[0] + timedelta(days=o) for o in points]
