"""COD risk features, shared by training and serving so they can never drift apart.

Every feature is known when the buyer reaches checkout (no target leakage, AGENTS.md 9.1); the
API computes them from the account, the order history and the quote. See docs/ml/cod-risk.md.
"""

import math
from collections.abc import Callable, Sequence
from typing import Literal

from pydantic import BaseModel, Field

Zone = Literal["local", "city", "hill"]
ZONE_ORDER: dict[str, int] = {"local": 0, "city": 1, "hill": 2}
PredictFn = Callable[[list[list[float]]], list[float]]  # rows in, risk scores out


class CodRiskFeatures(BaseModel):
    """One checkout, as the API sees it before the buyer pays."""

    order_value_paisa: int = Field(ge=0, description="Items plus delivery, whole checkout")
    item_count: int = Field(ge=1, le=1000)
    zone: Zone = Field(description="The furthest delivery zone in the checkout")
    account_age_days: int = Field(ge=0, description="0 for guests")
    is_guest: bool
    phone_verified: bool = Field(description="Signed in with a code sent to their phone")
    prior_completed: int = Field(ge=0, description="Earlier orders delivered, account or phone")
    prior_failed: int = Field(ge=0, description="Earlier orders refused or not delivered")
    address_flags: int = Field(
        ge=0, le=3, description="Address warnings: no ward, no tole, no or short landmark"
    )
    night_order: bool = Field(description="Placed between 22:00 and 05:59 Kathmandu time")


# Order of the model's input columns. Changing it needs retraining (the artifact stores it).
FEATURES: tuple[str, ...] = (
    "log_order_value",
    "item_count",
    "zone",
    "account_age_days",
    "is_guest",
    "phone_verified",
    "prior_completed",
    "prior_failed",
    "address_flags",
    "night_order",
)

# What each feature means to a person when it pushes the risk up. Which ones are shown is decided
# by the model (feature contributions, AGENTS.md 9.4); this only words them.
REASONS: dict[str, tuple[str, str]] = {
    "log_order_value": ("high_order_value", "High order value"),
    "item_count": ("many_items", "Many items in one order"),
    "zone": ("distant_area", "Delivery outside the seller's area"),
    "account_age_days": ("new_account", "New account"),
    "is_guest": ("guest_checkout", "Checking out as a guest"),
    "phone_verified": ("phone_not_verified", "Phone number not verified"),
    "prior_completed": ("few_completed_orders", "Few completed orders so far"),
    "prior_failed": ("previous_failed_deliveries", "Earlier deliveries were refused or failed"),
    "address_flags": ("incomplete_address", "Address is missing details"),
    "night_order": ("late_night_order", "Placed late at night"),
}


def to_row(f: CodRiskFeatures) -> list[float]:
    """The model's input row for one checkout, in FEATURES order."""
    return [
        math.log1p(f.order_value_paisa / 100),
        float(f.item_count),
        float(ZONE_ORDER[f.zone]),
        float(f.account_age_days),
        float(f.is_guest),
        float(f.phone_verified),
        float(f.prior_completed),
        float(f.prior_failed),
        float(f.address_flags),
        float(f.night_order),
    ]


def level_for(score: float, medium: float, high: float) -> Literal["low", "medium", "high"]:
    if score >= high:
        return "high"
    if score >= medium:
        return "medium"
    return "low"


# For a guest, account age and phone verification are not separate choices: they come with
# checking out as a guest, so the three are explained together as one reason.
_GUEST_GROUP = ("is_guest", "account_age_days", "phone_verified")


def _groups(f: CodRiskFeatures) -> list[tuple[str, list[int]]]:
    index = {name: i for i, name in enumerate(FEATURES)}
    if not f.is_guest:
        return [(name, [i]) for name, i in index.items()]
    rest = [(name, [i]) for name, i in index.items() if name not in _GUEST_GROUP]
    return [("is_guest", [index[n] for n in _GUEST_GROUP]), *rest]


def contributions(
    predict: PredictFn, f: CodRiskFeatures, reference: Sequence[float]
) -> list[tuple[str, float]]:
    """How much each feature raises this order's score above a typical trusted order's.

    Occlusion: put one feature (or the guest group) back to the reference value and see how far
    the score falls. All variants go to the model in one batch: one extra call per explanation.
    """
    row = to_row(f)
    groups = _groups(f)
    variants = [row]
    for _, cols in groups:
        changed = list(row)
        for i in cols:
            changed[i] = reference[i]
        variants.append(changed)
    scores = predict(variants)
    return [(name, scores[0] - scores[k + 1]) for k, (name, _) in enumerate(groups)]


# A reason must move the score by at least this much, and by at least this share of the strongest
# reason, so a slightly-above-typical value is not shown as a cause next to a real one.
MIN_EFFECT = 0.02
MIN_SHARE_OF_STRONGEST = 0.1


def top_reasons(contribs: Sequence[tuple[str, float]], *, limit: int = 3) -> list[tuple[str, str]]:
    """The features that raised the score most, as (code, text), strongest first."""
    strongest = max((effect for _, effect in contribs), default=0.0)
    floor = max(MIN_EFFECT, MIN_SHARE_OF_STRONGEST * strongest)
    ranked = sorted((c for c in contribs if c[1] >= floor), key=lambda c: -c[1])
    return [REASONS[name] for name, _ in ranked[:limit]]
