import json
from typing import Any

import joblib
import numpy as np
import pytest

from app.recommender import KIND_WEIGHT, Hybrid, history_weights
from training.recommender import baseline, model
from training.recommender.data import TRAIN, VALIDATION, load_catalogue, text_of
from training.recommender.evaluate import Case, cases, ranking_metrics, ratings, rmse
from training.synthetic.shoppers import COMPLEMENTS, Event, Product, ShopperRules, generate

LABEL = "synthetic data: shows the method works, not real-world accuracy"
SMALL = ShopperRules(shoppers=300)


@pytest.fixture(scope="module")
def products() -> list[Product]:
    return [Product(i.slug, i.group, i.brand, i.price_npr) for i in load_catalogue()]


# --- catalogue and generator -------------------------------------------------------------------


def test_catalogue_has_unique_products_with_words() -> None:
    items = load_catalogue()
    assert len(items) == 759
    assert len({i.slug for i in items}) == len(items)
    assert all(i.title in text_of(i) and i.subcategory in text_of(i) for i in items)


def test_the_review_and_forecast_models_keep_the_products_of_their_reports() -> None:
    first = load_catalogue(first=True)
    assert len(first) == 695
    assert "Kids' Fashion" not in {i.category for i in first}


def test_children_s_clothes_are_recommended_for_children_s_clothes(
    recommender: dict[str, Any],
) -> None:
    items = recommender["dataset"].items
    served = joblib.load(recommender["root"] / "artifacts" / recommender["artifact"])["model"]
    frock = next(n for n, i in enumerate(items) if i.slug == "generic-girls-strawberry-print-dress")
    picks = [items[i].category for i in served.rank({frock: 1.0}, 5)]
    assert picks.count("Kids' Fashion") >= 3


def test_every_complement_is_a_real_subcategory(products: list[Product]) -> None:
    groups = {p.group for p in products}
    for source, targets in COMPLEMENTS.items():
        assert source in groups
        assert set(targets) <= groups


def test_generator_is_reproducible_and_in_time_order(products: list[Product]) -> None:
    first, _ = generate(products, SMALL, seed=7)
    again, _ = generate(products, SMALL, seed=7)
    other, _ = generate(products, SMALL, seed=8)
    assert first == again
    assert first != other
    days = [e.day for e in first]
    assert days == sorted(days)
    assert all(0 <= d < SMALL.days + 1 for d in days)


def test_generator_follows_its_rules(products: list[Product]) -> None:
    events, hidden = generate(products, SMALL, seed=3)
    launch = hidden["launch"]
    assert isinstance(launch, np.ndarray)
    assert all(e.day >= launch[e.item] for e in events)  # nothing is seen before it is on sale
    assert 0.05 < float(np.mean(launch > 0)) < 0.25  # about new_share of products are added later
    viewed: dict[tuple[int, int], float] = {}
    for e in events:
        if e.kind == "view":
            viewed.setdefault((e.shopper, e.item), e.day)
        else:
            assert e.kind == "purchase"
            assert viewed.get((e.shopper, e.item), np.inf) <= e.day  # bought what they viewed
    stars = [e.rating for e in events if e.rating is not None]
    assert stars and set(stars) <= {1, 2, 3, 4, 5}
    assert all(e.kind == "purchase" for e in events if e.rating is not None)


def test_split_is_by_time(recommender: dict[str, Any]) -> None:
    data = recommender["dataset"]
    t1, t2 = data.cutoffs
    assert max(e.day for e in data.train) < t1 <= min(e.day for e in data.validation)
    assert max(e.day for e in data.validation) < t2 <= min(e.day for e in data.test)
    total = len(data.train) + len(data.validation) + len(data.test)
    assert len(data.train) / total == pytest.approx(TRAIN, abs=0.01)
    assert len(data.validation) / total == pytest.approx(VALIDATION, abs=0.01)


# --- the shared hybrid -------------------------------------------------------------------------


def _tiny(alpha: float) -> Hybrid:
    """Product 0 was bought with product 1, and reads like product 2. Product 3 is unrelated."""
    together = np.zeros((4, 4), dtype=np.float32)
    content = np.zeros((4, 4), dtype=np.float32)
    together[0, 1] = together[1, 0] = 0.9
    content[0, 2] = content[2, 0] = 0.6
    return Hybrid(["a", "b", "c", "d"], content, together, alpha)


def test_history_weights_add_up_by_kind() -> None:
    assert history_weights([(1, "view"), (1, "purchase"), (2, "cart")]) == {
        1: KIND_WEIGHT["view"] + KIND_WEIGHT["purchase"],
        2: KIND_WEIGHT["cart"],
    }


def test_hybrid_mixes_both_votes_and_names_the_reason() -> None:
    picks = _tiny(0.6).recommend({0: 1.0}, k=10)  # each vote is scaled to 1, then mixed 60/40
    assert [(p.item, p.reason, p.because) for p in picks] == [
        (1, "chosen_together", 0),
        (2, "similar", 0),
    ]  # product 3 has no vote at all, so it is not padded in
    assert [p.score for p in picks] == pytest.approx([0.6, 0.4])


def test_alpha_picks_one_vote_or_the_other() -> None:
    assert _tiny(1.0).rank({0: 1.0}, k=10) == [1]
    assert _tiny(0.0).rank({0: 1.0}, k=10) == [2]


def test_rank_leaves_out_history_and_exclusions() -> None:
    hybrid = _tiny(0.5)
    assert hybrid.rank({0: 1.0}, k=10, exclude=[1]) == [2]
    assert hybrid.rank({0: 1.0, 1: 1.0}, k=10) == [2]
    assert hybrid.rank({}, k=10) == []


def test_hybrid_refuses_mismatched_matrices() -> None:
    with pytest.raises(ValueError, match="square"):
        Hybrid(["a", "b"], np.zeros((2, 2), np.float32), np.zeros((3, 3), np.float32), 0.5)


# --- baselines, similarity and metrics ---------------------------------------------------------


def _events(rows: list[tuple[int, int, str]]) -> list[Event]:
    return [Event(shopper, float(n), item, kind) for n, (shopper, item, kind) in enumerate(rows)]


def test_popularity_counts_each_shopper_once_at_their_strongest_touch() -> None:
    pop = baseline.popularity(
        _events(
            [(0, 1, "view"), (0, 1, "view"), (0, 1, "purchase"), (1, 1, "view"), (1, 2, "view")]
        ),
        3,
    )
    assert pop.tolist() == [0.0, KIND_WEIGHT["purchase"] + KIND_WEIGHT["view"], KIND_WEIGHT["view"]]


def test_popular_baselines_rank_and_skip_history() -> None:
    pop = np.array([5.0, 4.0, 3.0, 2.0, 1.0])
    assert baseline.Popular(pop).rank({0: 1.0}, k=2) == [1, 2]
    by_group = baseline.PopularInGroup(pop, ["x", "y", "y", "x", "z"])
    # Mostly group y, a little x: y's best first, then x's, then the rest by overall popularity.
    assert by_group.rank({1: 3.0, 3: 1.0}, k=4) == [2, 0, 4]
    assert by_group.rank({1: 3.0, 3: 1.0}, k=1) == [2]


def test_together_similarity_is_symmetric_and_shrinks_rare_pairs() -> None:
    events = _events(
        [(0, 0, "view"), (0, 1, "view"), (1, 0, "view"), (1, 1, "view"), (2, 2, "view")]
    )
    plain = model.together_similarity(events, 3, shrink=0.0)
    shrunk = model.together_similarity(events, 3, shrink=2.0)
    assert np.allclose(plain, plain.T)
    assert np.all(np.diag(plain) == 0)
    assert plain[0, 1] == pytest.approx(1.0)
    assert shrunk[0, 1] == pytest.approx(0.5)  # 2 shoppers / (2 + 2)
    assert plain[0, 2] == 0


def test_content_similarity_prefers_shared_words() -> None:
    sim = model.content_similarity(["red cotton kurta", "blue cotton kurta", "steel water bottle"])
    assert np.all(np.diag(sim) == 0)
    assert sim[0, 1] > sim[0, 2] >= 0


def test_fit_needs_a_grid() -> None:
    with pytest.raises(ValueError, match="at least one"):
        model.fit(["a"], np.zeros((1, 1), np.float32), [], [], alphas=())


def test_cases_need_history_and_something_new() -> None:
    history = _events([(0, 1, "view"), (1, 2, "purchase")])
    window = _events([(0, 1, "view"), (0, 3, "view"), (1, 2, "view"), (2, 4, "view")])
    assert cases(history, window) == [Case(0, {1: KIND_WEIGHT["view"]}, frozenset({3}))]


class _Fixed:
    def __init__(self, ranked: list[int]) -> None:
        self.ranked = ranked

    def rank(self, weights: dict[int, float], k: int, exclude: Any = ()) -> list[int]:
        return self.ranked[:k]


def test_ranking_metrics_by_hand() -> None:
    case = Case(0, {9: 1.0}, frozenset({1, 2}))
    perfect = ranking_metrics(_Fixed([1, 2]), [case], k=10)
    assert perfect["precision"] == 0.2
    assert perfect["recall"] == 1.0
    assert perfect["ndcg"] == 1.0
    half = ranking_metrics(_Fixed([5, 1]), [case], k=10)
    assert half["recall"] == 0.5
    assert half["ndcg"] == pytest.approx((1 / np.log2(3)) / (1 + 1 / np.log2(3)), abs=1e-4)
    assert ranking_metrics(_Fixed([]), [case], k=10)["hit_rate"] == 0.0
    with pytest.raises(ValueError):
        ranking_metrics(_Fixed([]), [])


def test_star_models() -> None:
    train = [(0, 0, 5), (0, 1, 5), (1, 0, 3), (1, 1, 3), (2, 0, 4)]
    biases = baseline.Biases(train, shrink=0.0)
    assert biases.mean == 4.0
    assert biases.predict(0, 0) > biases.predict(1, 0)
    assert biases.predict(99, 99) == 4.0  # unknown shopper and product: the average
    together = np.zeros((3, 3), np.float32)
    knn = model.ItemNeighbours(biases, together, train)
    assert knn.predict(0, 2) == biases.predict(0, 2)  # nothing similar rated: the baseline
    assert rmse(lambda u, i: 4.0, [(0, 0, 5), (0, 1, 3)]) == 1.0
    with pytest.raises(ValueError):
        baseline.Biases([])
    assert ratings([Event(0, 0.0, 1, "purchase", 4), Event(0, 0.0, 2, "view")]) == [(0, 1, 4)]


# --- training ----------------------------------------------------------------------------------


def test_report_compares_every_ranker_on_the_same_cases(recommender: dict[str, Any]) -> None:
    report = json.loads((recommender["root"] / recommender["report"]).read_text())
    assert report["label"] == LABEL
    assert report["data"]["split"] == "event time 70/15/15"
    assert report["validation"]["search"]["chosen"]["alpha"] in (0.0, 0.5, 1.0)
    names = {"popular", "popular_in_subcategory", "text_only", "behaviour_only", "hybrid"}
    assert set(report["test"]) == names
    shoppers = {m["shoppers"] for m in report["test"].values()}
    assert shoppers == {report["data"]["shoppers_evaluated"]["test"]}
    assert report["test"]["hybrid"]["precision"] > report["test"]["popular"]["precision"]
    assert report["test"]["hybrid"]["recall"] > report["test"]["popular"]["recall"]
    assert report["new_product_recall"]["behaviour_only"] == 0.0  # it cannot know new products
    assert report["seed_check"]["seeds"] == [1, 2]
    slugs = {i.slug for i in recommender["dataset"].items}
    for example in report["example_recommendations"]:
        for pick in example["recommended"]:
            assert pick["reason"] in ("chosen_together", "similar")
            assert {pick["slug"], pick["because"]} <= slugs
            assert pick["slug"] not in example["history"]


def test_artifact_is_named_and_described(recommender: dict[str, Any]) -> None:
    stem = recommender["artifact"].removesuffix(".joblib")
    assert stem.startswith("recommender-1.1.0-")
    meta = json.loads((recommender["root"] / "artifacts" / f"{stem}.json").read_text())
    assert meta["name"] == "recommender"
    assert meta["products"] == 759
    assert meta["label"] == LABEL


def test_same_data_and_seed_give_the_same_report(
    recommender: dict[str, Any], tmp_path: Any
) -> None:
    from training.recommender import train

    (tmp_path / "artifacts").mkdir()
    again = train.run(recommender["dataset"], tmp_path, (0.0, 0.5, 1.0), (5.0,), (1, 2))
    assert again["run_id"] == recommender["run_id"]
