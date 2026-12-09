"""One evaluation for every method: rolling forecasts from weekly origins inside a window.

From each origin (every 7 days, while the whole horizon fits in the window) each method forecasts
the next HORIZON days from the sales before the origin. MAE and RMSE are pooled over products,
origins and days ahead, in units per product-day.
"""

from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray

HORIZON = 14
STEP = 7

# (all sales, origins) -> forecasts shaped origins x products x days ahead
Method = Callable[[NDArray[np.float64], list[int]], NDArray[np.float64]]


def origins(start: int, end: int, horizon: int = HORIZON) -> list[int]:
    return list(range(start, end - horizon + 1, STEP))


def actuals(
    y: NDArray[np.float64], points: list[int], horizon: int = HORIZON
) -> NDArray[np.float64]:
    return np.stack([y[:, o : o + horizon] for o in points])


def metrics(truth: NDArray[np.float64], pred: NDArray[np.float64]) -> dict[str, float]:
    err = pred - truth
    mean = float(truth.mean())
    week1, week2 = err[..., :7], err[..., 7:]
    return {
        "mae": round(float(np.abs(err).mean()), 4),
        "rmse": round(float(np.sqrt((err**2).mean())), 4),
        "mae_week_1": round(float(np.abs(week1).mean()), 4),
        "mae_week_2": round(float(np.abs(week2).mean()), 4) if week2.size else 0.0,
        "relative_mae": round(float(np.abs(err).mean()) / mean, 4) if mean else 0.0,
        "bias": round(float(err.mean()), 4),
        "mean_units": round(mean, 4),
        "forecasts": int(err.size),
    }


def evaluate(method: Method, y: NDArray[np.float64], window: tuple[int, int]) -> dict[str, float]:
    points = origins(*window)
    return metrics(actuals(y, points), method(y, points))
