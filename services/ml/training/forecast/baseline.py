"""Seasonal naive (AGENTS.md 9.2): each day sells what the same weekday sold the week before."""

import numpy as np
from numpy.typing import NDArray

from app.forecast import PERIOD


def seasonal_naive(y: NDArray[np.float64], origin: int, horizon: int) -> NDArray[np.float64]:
    """Forecast days origin .. origin + horizon - 1 from the last full week before `origin`."""
    week = y[:, origin - PERIOD : origin]
    result: NDArray[np.float64] = week[:, np.arange(horizon) % PERIOD]
    return result
