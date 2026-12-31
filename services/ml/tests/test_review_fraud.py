import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.registry import Registry
from app.review_fraud import BEHAVIOUR, FLAG_OF, FLAGS, ReviewFacts, behaviour_row
from training.recommender.data import load_catalogue
from training.review_fraud.data import TRAIN, VALIDATION, listings
from training.review_fraud.evaluate import metrics, tune
from training.synthetic.reviews import ASPECTS, NEPALI, ReviewRules, generate

LABEL = "synthetic data: shows the method works, not real-world accuracy"
SMALL = ReviewRules(
    genuine_reviewers=400, genuine_reviews=800, promo_campaigns=8, attack_campaigns=3
)


@pytest.fixture(scope="module")
def shop() -> list[Any]:
    return listings(load_catalogue(first=True))


def facts(**overrides: Any) -> ReviewFacts:
    base: dict[str, Any] = {
        "text": "Good product. Battery easily lasts a full day.",
        "rating": 4,
        "account_age_days": 300,
        "reviews_last_24h": 0,
        "product_rating_mean": 4.1,
        "product_rating_count": 12,
        "days_since_delivery": 5,
        "reviewer_reviews_before": 3,
        "reviewer_reviews_same_seller": 1,
        "recent_texts": [],
    }
    return ReviewFacts(**{**base, **overrides})


# --- generator ---------------------------------------------------------------------------------


def test_every_catalogue_category_has_aspects(shop: list[Any]) -> None:
    assert {x.category for x in shop} <= set(ASPECTS)
    assert all(x.seller for x in shop)


def test_generator_is_reproducible_and_in_time_order(shop: list[Any]) -> None:
    first, _ = generate(shop, SMALL, seed=4)
    again, _ = generate(shop, SMALL, seed=4)
    assert first == again
    assert [r.day for r in first] == sorted(r.day for r in first)


def test_counts_only_look_backwards(shop: list[Any]) -> None:
    reviews, hidden = generate(shop, SMALL, seed=5)
    assert reviews[0].reviewer_reviews_before == 0
    assert reviews[0].product_rating_count == 0 and reviews[0].product_rating_mean is None
    assert reviews[0].recent_texts == ()
    assert all(len(r.recent_texts) <= 50 for r in reviews)
    assert all(r.reviewer_reviews_same_seller <= r.reviewer_reviews_before for r in reviews)
    fakes = [r for r in reviews if r.fake]
    assert fakes and all(r.kind in ("promo", "attack") for r in fakes)
    assert all(r.rating == 1 for r in fakes if r.kind == "attack")
    assert len(hidden["dishonest_sellers"]) == SMALL.dishonest_sellers  # type: ignore[arg-type]


def test_careless_rings_burst_on_new_accounts(shop: list[Any]) -> None:
    reviews, _ = generate(shop, SMALL, seed=6)
    careless = [r for r in reviews if r.fake and not r.careful]
    genuine = [r for r in reviews if not r.fake]
    assert np.median([r.account_age_days for r in careless]) < SMALL.new_account_days
    assert np.median([r.account_age_days for r in genuine]) > 30


def test_nepali_phrases_are_not_a_sign_of_fakes(shop: list[Any]) -> None:
    """Writing Romanized Nepali must not look suspicious (or trustworthy): every kind of review
    uses it at the same rate."""
    reviews, _ = generate(shop, ReviewRules(), seed=7)

    def share(rows: list[Any]) -> float:
        return float(np.mean([any(p in r.text.lower() for p in NEPALI) for r in rows]))

    rules = ReviewRules()
    for group in (
        [r for r in reviews if r.fake and r.careful],
        [r for r in reviews if r.fake and not r.careful],
        [r for r in reviews if not r.fake],
    ):
        assert share(group) == pytest.approx(rules.nepali_share, abs=0.06)


# --- features and flags ------------------------------------------------------------------------


def test_behaviour_row() -> None:
    row = dict(zip(BEHAVIOUR, behaviour_row(facts(rating=1), 0.9), strict=True))
    assert row["rating_deviation"] == pytest.approx(3.1)
    assert row["max_similarity"] == 0.9
    assert row["extreme_rating"] == 1.0
    assert row["seller_share"] == pytest.approx(1 / 3)
    few = dict(
        zip(
            BEHAVIOUR,
            behaviour_row(facts(product_rating_count=2, reviewer_reviews_before=1), 0),
            strict=True,
        )
    )
    assert few["rating_deviation"] == 0.0  # fewer than 3 ratings: no average to deviate from
    assert few["seller_share"] == 0.0
    assert (
        dict(zip(BEHAVIOUR, behaviour_row(facts(reviews_last_24h=40), 0), strict=True))[
            "reviews_last_24h"
        ]
        == 10
    )


def test_an_unknown_delivery_time_pushes_neither_way(review_fraud: dict[str, Any]) -> None:
    detector = Registry(review_fraud["root"] / "artifacts").load().get("review_fraud").model  # type: ignore[union-attr]
    _, pushes = detector.parts([facts(days_since_delivery=None)])
    assert pushes[0][BEHAVIOUR.index("log_days_since_delivery")] == 0.0
    assert np.isfinite(detector.score([facts(days_since_delivery=None)])).all()


def test_every_flag_has_wording() -> None:
    assert set(FLAG_OF.values()) | {"wording_like_fakes"} == set(FLAGS)


def test_threshold_and_metrics_by_hand() -> None:
    y = np.array([0, 0, 1, 1])
    scores = np.array([0.1, 0.6, 0.4, 0.9])
    assert tune(y, scores) == pytest.approx(0.4)  # flags 0.4 and up: F1 0.8
    m = metrics(y, scores, 0.5)
    assert (m["precision"], m["recall"], m["share_flagged"]) == (0.5, 0.5, 0.5)


# --- training and the service ------------------------------------------------------------------


def test_report_compares_both_models_on_the_same_splits(review_fraud: dict[str, Any]) -> None:
    report = json.loads((review_fraud["root"] / review_fraud["report"]).read_text())
    assert report["label"] == LABEL
    assert report["data"]["split"] == "posting time 70/15/15"
    rows = report["data"]["rows"]
    total = sum(r["reviews"] for r in rows.values())
    assert rows["train"]["reviews"] / total == pytest.approx(TRAIN, abs=0.01)
    assert rows["validation"]["reviews"] / total == pytest.approx(VALIDATION, abs=0.01)
    for name in ("baseline", "detector"):
        assert report[name]["test"]["reviews"] == rows["test"]["reviews"]
        assert 0 < report[name]["threshold"] < 1
    assert set(report["detector"]["behaviour_weights"]) == set(BEHAVIOUR)
    assert report["detector"]["behaviour_weights"]["log_account_age"] < 0  # newer is riskier
    assert report["detector"]["behaviour_weights"]["max_similarity"] > 0
    assert report["seed_check"]["seeds"] == [1, 2]
    for example in report["example_flags"]:
        assert set(example["flags"]) <= set(FLAGS)


def client(review_fraud: dict[str, Any]) -> TestClient:
    return TestClient(create_app(Registry(review_fraud["root"] / "artifacts").load()))


def test_review_fraud_needs_a_model(tmp_path: Path) -> None:
    c = TestClient(create_app(Registry(tmp_path).load()))
    response = c.post("/v1/review-fraud", json=facts().model_dump())
    assert response.status_code == 503
    assert response.json() == {"detail": "model_not_loaded"}


def test_a_ring_review_is_flagged_with_reasons(review_fraud: dict[str, Any]) -> None:
    script = "Best product ever!!! Everyone should buy Goldstar shoes. Best seller on Cartmandu!"
    ring = facts(
        text=script,
        rating=5,
        account_age_days=1,
        reviews_last_24h=3,
        product_rating_mean=3.0,
        product_rating_count=10,
        days_since_delivery=0.05,
        reviewer_reviews_before=3,
        reviewer_reviews_same_seller=3,
        recent_texts=[script.replace("ever", "really ever"), "Good product."],
    )
    body = client(review_fraud).post("/v1/review-fraud", json=ring.model_dump()).json()
    assert body["flagged"] is True
    assert body["score"] > 0.9
    assert 1 <= len(body["flags"]) <= 3
    assert {f["code"] for f in body["flags"]} <= set(FLAGS)
    assert all(f["text"] == FLAGS[f["code"]] for f in body["flags"])
    assert body["model_version"].startswith("review_fraud-1.0.0-")


def test_an_ordinary_review_passes_without_flags(review_fraud: dict[str, Any]) -> None:
    body = client(review_fraud).post("/v1/review-fraud", json=facts().model_dump()).json()
    assert body["flagged"] is False
    assert body["flags"] == []


@pytest.mark.parametrize(
    "change",
    [{"rating": 6}, {"text": ""}, {"account_age_days": -1}, {"recent_texts": ["x"] * 51}],
)
def test_review_fraud_rejects_bad_requests(
    review_fraud: dict[str, Any], change: dict[str, Any]
) -> None:
    payload = {**facts().model_dump(), **change}
    assert client(review_fraud).post("/v1/review-fraud", json=payload).status_code == 422
