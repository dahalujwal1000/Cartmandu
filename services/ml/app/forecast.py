"""Demand forecasting shared by training and serving (AGENTS.md 9.2, ADR 0020).

Two methods, both forecasting daily units from a product's own recent sales:

- Holt-Winters exponential smoothing: level, damped trend and a weekly pattern, updated day by
  day. Its three smoothing weights are chosen on validation data.
- A random forest over lag features, trained on many products at once. Every feature and the
  target are divided by the product's mean daily sales over the last 28 days, so one forest
  serves products that sell 0.2 or 20 a day. Each day ahead is forecast directly from the same
  history (days ahead is a feature), so errors do not feed back. Whether it learns the ratio or
  its logarithm (closer to a median, so less pulled by one-off bulk orders) is a setting chosen
  on validation.

The restock suggestion is the textbook reorder point: expected demand over the seller's restock
lead time plus safety stock z * sigma * sqrt(lead time), sigma being the spread of the last 28
days' sales and z = 1.65 (enough stock for about 95% of restock cycles if daily sales were
normal).
"""

import math
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Annotated, Any

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, Field

CONTEXT = 28  # days of history the forest's features look at
LAGS = 14
PERIOD = 7
MAX_HORIZON = 28
DAMPING = 0.9  # Holt-Winters trend damping, fixed (not tuned)
INIT_DAYS = 28  # Holt-Winters starts from this many first days
SERVICE_Z = 1.65
MAX_HISTORY = 400
FEATURES = (
    *(f"lag_{k}" for k in range(1, LAGS + 1)),
    "mean_7",
    "weekday_mean",
    "log_scale",
    "days_ahead",
    *(f"weekday_{d}" for d in range(7)),
    "year_sin",
    "year_cos",
)


# --- the forest's features -------------------------------------------------------------------


def scale_of(history: NDArray[np.float64]) -> NDArray[np.float64]:
    """Mean daily units over the last CONTEXT days, per row."""
    result: NDArray[np.float64] = history[:, -CONTEXT:].mean(axis=1)
    return result


def features(history: NDArray[np.float64], first_day: date, ahead: int) -> NDArray[np.float64]:
    """Features for forecasting the day `ahead` days after `first_day` (0: first_day itself)
    from each row's last CONTEXT days of history, which end the day before `first_day`. Sales
    are divided by the row's scale; rows whose scale is 0 get zeros and are forecast 0."""
    hist = history[:, -CONTEXT:]
    scale = scale_of(hist)
    safe = np.where(scale > 0, scale, 1.0)[:, None]
    lags = hist[:, -LAGS:][:, ::-1] / safe
    mean_7 = hist[:, -7:].mean(axis=1, keepdims=True) / safe
    # The same weekday as the target day, over the history (index CONTEXT - 1 is the day before
    # first_day, so the target sits at CONTEXT + ahead).
    same = [i for i in range(CONTEXT + ahead - PERIOD, -1, -PERIOD) if i < CONTEXT]
    weekday_mean = hist[:, same].mean(axis=1, keepdims=True) / safe
    target = first_day + timedelta(days=ahead)
    weekday = np.zeros((len(hist), 7))
    weekday[:, target.weekday()] = 1.0
    angle = 2 * math.pi * target.timetuple().tm_yday / 365.25
    n = len(hist)
    return np.hstack(
        [
            lags,
            mean_7,
            weekday_mean,
            np.log1p(scale)[:, None],
            np.full((n, 1), float(ahead)),
            weekday,
            np.tile([math.sin(angle), math.cos(angle)], (n, 1)),
        ]
    )


def padded(history: NDArray[np.float64]) -> NDArray[np.float64]:
    """Left-pad with zeros to CONTEXT days (a product listed recently sold nothing before)."""
    short = CONTEXT - history.shape[1]
    return np.pad(history, ((0, 0), (short, 0))) if short > 0 else history


def to_target(
    units: NDArray[np.float64], scale: NDArray[np.float64], log: bool
) -> NDArray[np.float64]:
    ratio = units / scale
    result: NDArray[np.float64] = np.log1p(ratio) if log else ratio
    return result


def forest_forecast(
    forest: Any, history: NDArray[np.float64], first_day: date, horizon: int, log: bool
) -> NDArray[np.float64]:
    """Forecast `horizon` days for each row, each day ahead directly from the same history."""
    hist = padded(np.asarray(history, dtype=np.float64))
    scale = scale_of(hist)
    out = np.zeros((len(hist), horizon))
    for ahead in range(horizon):
        raw = forest.predict(features(hist, first_day, ahead))
        ratio = np.expm1(raw) if log else raw
        out[:, ahead] = np.clip(ratio, 0.0, None) * scale
    out[scale == 0] = 0.0
    return out


# --- Holt-Winters ------------------------------------------------------------------------------


@dataclass(frozen=True)
class Smoothing:
    alpha: float  # level
    beta: float  # trend
    gamma: float  # weekly pattern


def smoothing_states(
    y: NDArray[np.float64], p: Smoothing, origins: list[int]
) -> dict[int, tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]]:
    """(level, trend, weekly pattern) of every row just before each origin day, running the
    updates over the columns of `y` (days, oldest first)."""
    n, t = y.shape
    # Start from the first four weeks (or what there is): their mean, and each weekday's
    # average difference from it.
    first = y[:, : min(INIT_DAYS, t)]
    level = first.mean(axis=1)
    trend = np.zeros(n)
    season = np.zeros((n, PERIOD))
    for d in range(min(PERIOD, first.shape[1])):
        season[:, d] = first[:, d::PERIOD].mean(axis=1) - level
    wanted = set(origins)
    states = {}
    for day in range(t + 1):
        if day in wanted:
            states[day] = (level.copy(), trend.copy(), season.copy())
        if day == t:
            break
        s = day % PERIOD
        value = y[:, day]
        new_level = p.alpha * (value - season[:, s]) + (1 - p.alpha) * (level + DAMPING * trend)
        trend = p.beta * (new_level - level) + (1 - p.beta) * DAMPING * trend
        season[:, s] = p.gamma * (value - new_level) + (1 - p.gamma) * season[:, s]
        level = new_level
    return states


def smoothing_forecast(
    state: tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]],
    origin: int,
    horizon: int,
) -> NDArray[np.float64]:
    level, trend, season = state
    damp = np.cumsum(DAMPING ** np.arange(1, horizon + 1))
    idx = (origin + np.arange(horizon)) % PERIOD
    out = level[:, None] + damp[None, :] * trend[:, None] + season[:, idx]
    result: NDArray[np.float64] = np.clip(out, 0.0, None)
    return result


# --- the served model ----------------------------------------------------------------------


class ForecastModel:
    """What `make train` saves: the method that did best on validation, with its settings."""

    def __init__(
        self,
        method: str,
        forest: Any = None,
        smoothing: Smoothing | None = None,
        log_target: bool = False,
        correction: float = 1.0,
    ):
        if method not in ("forest", "smoothing"):
            raise ValueError(method)
        self.method = method
        self.forest = forest
        self.smoothing = smoothing
        self.log_target = log_target
        # The forest learns a logarithm, so its forecasts sit near the median and undershoot
        # total demand; this factor, learned on validation, scales them back to the mean, which
        # restocking needs.
        self.correction = correction

    def forecast(self, history: list[float], last_day: date, horizon: int) -> list[float]:
        y = np.asarray([history], dtype=np.float64)
        first = last_day + timedelta(days=1)
        if self.method == "forest":
            out = forest_forecast(self.forest, y, first, horizon, self.log_target)[0]
            out = out * self.correction
        else:
            if self.smoothing is None:
                raise ValueError("a smoothing model needs its weights")
            t = y.shape[1]
            states = smoothing_states(y, self.smoothing, [t])
            out = smoothing_forecast(states[t], t, horizon)[0]
        return [float(v) for v in out]


@dataclass(frozen=True)
class Restock:
    needed: bool
    quantity: int
    reorder_point: float
    days_of_cover: float | None


def restock(forecast: list[float], history: list[float], stock: int, lead_time: int) -> Restock:
    """Reorder when stock would not last the lead time with safety stock; then order enough for
    the whole forecast horizon plus the safety stock."""
    recent = np.asarray(history[-CONTEXT:], dtype=np.float64)
    sigma = float(recent.std()) if len(recent) > 1 else 0.0
    lead = min(lead_time, len(forecast))
    safety = SERVICE_Z * sigma * math.sqrt(lead_time)
    reorder_point = float(sum(forecast[:lead])) + safety
    daily = float(np.mean(forecast)) if forecast else 0.0
    needed = daily > 0 and stock < reorder_point
    quantity = max(0, math.ceil(sum(forecast) + safety - stock)) if needed else 0
    cover = round(stock / daily, 1) if daily > 0 else None
    return Restock(needed, quantity, round(reorder_point, 2), cover)


# --- requests ------------------------------------------------------------------------------


Units = Annotated[float, Field(ge=0, le=1_000_000)]


class ForecastRequest(BaseModel):
    """What the API's batch sends for one listing: its recent daily sales and stock."""

    seller: str = Field(min_length=1, max_length=64)
    product: str = Field(min_length=1, max_length=200)
    horizon: int = Field(default=14, ge=1, le=28)
    last_day: date  # the day the history ends (Kathmandu calendar)
    # Units per day, oldest first, from the day the listing went on sale (at most MAX_HISTORY).
    history: list[Units] = Field(min_length=1, max_length=MAX_HISTORY)
    stock: int = Field(ge=0)
    lead_time_days: int = Field(default=7, ge=1, le=60)
