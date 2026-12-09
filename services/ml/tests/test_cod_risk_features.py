import math

import pytest
from pydantic import ValidationError

from app.cod_risk import (
    FEATURES,
    REASONS,
    CodRiskFeatures,
    contributions,
    level_for,
    to_row,
    top_reasons,
)

TRUSTED = CodRiskFeatures(
    order_value_paisa=220_000,
    item_count=1,
    zone="local",
    account_age_days=200,
    is_guest=False,
    phone_verified=True,
    prior_completed=3,
    prior_failed=0,
    address_flags=0,
    night_order=False,
)


def test_row_follows_the_feature_order() -> None:
    row = to_row(TRUSTED.model_copy(update={"zone": "hill", "night_order": True}))
    assert len(row) == len(FEATURES) == len(REASONS)
    named = dict(zip(FEATURES, row, strict=True))
    assert named["log_order_value"] == pytest.approx(math.log1p(2_200))
    assert named["zone"] == 2.0
    assert named["night_order"] == 1.0
    assert named["is_guest"] == 0.0


def test_every_feature_has_a_reason() -> None:
    assert set(REASONS) == set(FEATURES)


@pytest.mark.parametrize(
    ("score", "level"),
    [(0.0, "low"), (0.199, "low"), (0.2, "medium"), (0.499, "medium"), (0.5, "high")],
)
def test_levels_at_the_thresholds(score: float, level: str) -> None:
    assert level_for(score, medium=0.2, high=0.5) == level


def test_remote_zone_is_refused_because_cod_is_off_there() -> None:
    with pytest.raises(ValidationError):
        CodRiskFeatures.model_validate({**TRUSTED.model_dump(), "zone": "remote"})
    with pytest.raises(ValidationError):
        CodRiskFeatures.model_validate({**TRUSTED.model_dump(), "order_value_paisa": -1})


def _additive(weights: dict[str, float]) -> object:
    """A fake model: score = sum of weight * feature value, so contributions are known exactly."""
    index = {name: i for i, name in enumerate(FEATURES)}

    def predict(rows: list[list[float]]) -> list[float]:
        return [sum(w * row[index[n]] for n, w in weights.items()) for row in rows]

    return predict


def test_contributions_measure_the_fall_when_a_feature_goes_back_to_the_reference() -> None:
    predict = _additive({"prior_failed": 0.1, "address_flags": 0.05, "zone": 0.02})
    order = TRUSTED.model_copy(update={"prior_failed": 2, "address_flags": 1})
    effects = dict(contributions(predict, order, to_row(TRUSTED)))  # type: ignore[arg-type]
    assert effects["prior_failed"] == pytest.approx(0.2)
    assert effects["address_flags"] == pytest.approx(0.05)
    assert effects["zone"] == pytest.approx(0.0)


def test_a_guest_gets_one_reason_for_guest_age_and_phone_together() -> None:
    predict = _additive({"is_guest": 0.1, "account_age_days": -0.001, "phone_verified": -0.05})
    guest = TRUSTED.model_copy(
        update={"is_guest": True, "account_age_days": 0, "phone_verified": False}
    )
    effects = dict(contributions(predict, guest, to_row(TRUSTED)))  # type: ignore[arg-type]
    assert "account_age_days" not in effects and "phone_verified" not in effects
    # Guest (+0.1) plus no account age (+0.2) plus unverified phone (+0.05).
    assert effects["is_guest"] == pytest.approx(0.35)
    assert [c for c, _ in top_reasons(list(effects.items()))] == ["guest_checkout"]


def test_top_reasons_strongest_first_at_most_three() -> None:
    contribs = [
        ("zone", 0.05),
        ("prior_failed", 0.30),
        ("address_flags", 0.10),
        ("night_order", 0.04),
        ("item_count", -0.2),
    ]
    assert [c for c, _ in top_reasons(contribs)] == [
        "previous_failed_deliveries",
        "incomplete_address",
        "distant_area",
    ]
    assert top_reasons(contribs, limit=1) == [REASONS["prior_failed"]]


def test_tiny_effects_are_not_reasons() -> None:
    # Below the absolute floor.
    assert top_reasons([("zone", 0.019)]) == []
    # Above the floor but under a tenth of the strongest reason.
    assert [c for c, _ in top_reasons([("prior_failed", 0.4), ("zone", 0.03)])] == [
        "previous_failed_deliveries"
    ]
    assert top_reasons([]) == []
