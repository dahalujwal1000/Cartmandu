import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.cod_risk import FEATURES
from tests.conftest import SMALL
from training.cod_risk import train
from training.cod_risk.data import load
from training.cod_risk.evaluate import (
    DEPOSIT_MIN_SUPPORT,
    NEVER,
    Thresholds,
    metrics,
    tune,
)


def test_report_compares_baseline_and_model_on_the_same_splits(trained: dict[str, Any]) -> None:
    report = json.loads((trained["root"] / trained["report"]).read_text())
    assert report["label"] == "synthetic data: shows the method works, not real-world accuracy"
    assert report["data"]["split"] == "time-ordered 70/15/15"
    for name in ("baseline", "random_forest"):
        th = report[name]["thresholds"]
        assert 0 < th["medium"] < th["high"]
        for split in ("validation", "test"):
            m = report[name][split]
            assert m["orders"] == report["data"]["rows"][split]
            assert 0.5 < m["roc_auc"] <= 1
            assert m["share_low"] + m["share_medium"] + m["share_high"] == pytest.approx(
                1, abs=1e-3
            )
    assert set(report["random_forest"]["feature_importance"]) == set(FEATURES)


def test_artifact_is_named_and_described(trained: dict[str, Any], artifacts: Path) -> None:
    stem = trained["artifact"].removesuffix(".joblib")
    assert stem.startswith("cod_risk-1.0.0-")
    meta = json.loads((artifacts / f"{stem}.json").read_text())
    assert meta["features"] == list(FEATURES)
    assert meta["run_id"] == trained["run_id"]
    assert len(meta["reference"]) == len(FEATURES)
    assert "synthetic" in meta["label"]


def test_same_data_and_seed_give_the_same_results(trained: dict[str, Any], tmp_path: Path) -> None:
    (tmp_path / "artifacts").mkdir()
    again = train.run(
        load(SMALL), tmp_path, {"max_depth": (6,), "min_samples_leaf": (20,)}, 40, (1, 2)
    )
    assert again["run_id"] == trained["run_id"]
    assert again["random_forest"]["test"] == trained["random_forest"]["test"]


def test_seed_check_repeats_both_models_on_other_data(trained: dict[str, Any]) -> None:
    check = trained["seed_check"]
    assert check["seeds"] == [1, 2]
    for name in ("baseline", "random_forest"):
        assert set(check[name]) == set(train.CHECK_METRICS)
        assert 0.5 < check[name]["roc_auc"]["mean"] <= 1
        assert check[name]["roc_auc"]["sd"] >= 0
    assert all(0 <= wins <= 2 for wins in check["forest_better_in"].values())


def test_other_seeds_give_other_data() -> None:
    assert load(SMALL, seed=1).test.y.tolist() != load(SMALL, seed=2).test.y.tolist()


def test_reference_profile_is_a_typical_trusted_order() -> None:
    ref = dict(zip(FEATURES, train.reference_profile(load(SMALL).train), strict=True))
    assert ref["is_guest"] == 0 and ref["phone_verified"] == 1
    assert ref["prior_failed"] == 0 and ref["address_flags"] == 0
    assert ref["zone"] == 0 and ref["night_order"] == 0
    assert ref["account_age_days"] > 0


def _scores(rng: np.random.Generator, n: int) -> tuple[np.ndarray, np.ndarray]:
    scores = rng.random(n)
    labels = (rng.random(n) < scores).astype(np.int64)  # calibrated by construction
    return scores, labels


def test_deposit_threshold_is_where_an_order_itself_is_more_likely_to_fail_than_not() -> None:
    scores, labels = _scores(np.random.default_rng(1), 20_000)
    th = tune(scores, labels)
    assert th.medium < th.high
    assert th.high == pytest.approx(0.5, abs=0.05)


def test_no_deposits_when_no_order_is_likely_to_fail() -> None:
    scores, labels = _scores(np.random.default_rng(2), 5_000)
    scores = scores * 0.4  # every order now fails at most 40% of the time
    labels = (np.random.default_rng(3).random(5_000) < scores).astype(np.int64)
    assert tune(scores, labels).high == NEVER


def test_a_handful_of_orders_cannot_set_the_deposit_threshold() -> None:
    rng = np.random.default_rng(4)
    scores = np.concatenate([rng.random(3_000) * 0.3, np.full(DEPOSIT_MIN_SUPPORT - 1, 0.95)])
    labels = np.concatenate(
        [(rng.random(3_000) < scores[:3_000]).astype(np.int64), np.ones(DEPOSIT_MIN_SUPPORT - 1)]
    ).astype(np.int64)
    assert tune(scores, labels).high == NEVER


def test_metrics_shares_and_recall() -> None:
    scores = np.array([0.1, 0.3, 0.6, 0.9])
    labels = np.array([0, 1, 0, 1])
    m = metrics(scores, labels, Thresholds(medium=0.25, high=0.8))
    assert (m["share_low"], m["share_medium"], m["share_high"]) == (0.25, 0.5, 0.25)
    assert m["flag_recall"] == 1.0
    assert m["flag_precision"] == pytest.approx(2 / 3, abs=1e-4)
    assert m["deposit_precision"] == 1.0 and m["deposit_recall"] == 0.5
