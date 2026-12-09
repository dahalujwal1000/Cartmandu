"""COD risk at checkout (AGENTS.md 9.2, ADR 0017): ask the ML scorer, or fall back to medium.

The level only changes the payment step: high asks for a deposit (ADR 0007). If the scorer is
off, slow, down or answers oddly, the order is treated as medium and a warning is logged
(AGENTS.md 9.5), so checkout never waits on or breaks because of the ML service.
"""

import logging
from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Literal, get_args
from zoneinfo import ZoneInfo

from app.core import ml
from app.core.config import get_settings
from app.modules.escrow.service import RiskLevel

log = logging.getLogger(__name__)
KATHMANDU = ZoneInfo("Asia/Kathmandu")

# Reason codes the ML service may send (services/ml/app/cod_risk.py REASONS). Anything else is
# dropped, so the web app only ever gets codes it has wording for.
CodRiskReason = Literal[
    "high_order_value",
    "many_items",
    "distant_area",
    "new_account",
    "guest_checkout",
    "phone_not_verified",
    "few_completed_orders",
    "previous_failed_deliveries",
    "incomplete_address",
    "late_night_order",
]
REASON_CODES: frozenset[str] = frozenset(get_args(CodRiskReason))


@dataclass(frozen=True)
class CodRiskInput:
    """What the scorer is told: only facts known before the buyer pays (docs/ml/cod-risk.md)."""

    order_value_paisa: int
    item_count: int
    zone: Literal["local", "city", "hill"]
    account_age_days: int
    is_guest: bool
    phone_verified: bool
    prior_completed: int
    prior_failed: int
    address_flags: int
    night_order: bool


@dataclass(frozen=True)
class CodRisk:
    level: RiskLevel
    fallback: bool
    score: float | None = None
    reasons: tuple[str, ...] = ()
    model_version: str | None = None


FALLBACK = CodRisk(RiskLevel.MEDIUM, fallback=True)


def is_night(moment: datetime) -> bool:
    """22:00 to 05:59 in Kathmandu."""
    hour = moment.astimezone(KATHMANDU).hour
    return hour >= 22 or hour < 6


def score(features: CodRiskInput) -> CodRisk:
    settings = get_settings()
    try:
        body = ml.post_json("/v1/cod-risk", asdict(features), timeout_ms=settings.ml_timeout_ms)
        level = RiskLevel(body["level"])
        value = float(body["score"])
        if not 0.0 <= value <= 1.0:
            raise ValueError(f"score {value} out of range")
        reasons = tuple(str(r["code"]) for r in body["reasons"] if str(r["code"]) in REASON_CODES)[
            :3
        ]
        version = str(body["model_version"])[:80]
    except ml.MlUnavailable as exc:
        log.warning("COD risk scorer unavailable (%s); treating the order as medium risk", exc)
        return FALLBACK
    except (KeyError, TypeError, ValueError) as exc:
        log.warning("COD risk scorer answer not understood (%s); treating as medium risk", exc)
        return FALLBACK
    return CodRisk(level, fallback=False, score=value, reasons=reasons, model_version=version)
