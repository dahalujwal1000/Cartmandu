"""The one evaluation every recommender goes through, on the same cases (AGENTS.md 9.1).

A case is one shopper at the start of a window: what they touched before it (the history the
model sees) and the products they went on to touch in the window that were new to them (the
truth). Shoppers with no history, or nothing new in the window, are left out: no model could
score them.
"""

from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import Protocol

import numpy as np

from app.recommender import history_weights
from training.synthetic.shoppers import Event

K = 10


@dataclass(frozen=True)
class Case:
    shopper: int
    history: dict[int, float]
    truth: frozenset[int]


class Ranker(Protocol):
    def rank(self, weights: dict[int, float], k: int, exclude: Iterable[int] = ()) -> list[int]: ...


def cases(history: Iterable[Event], window: Iterable[Event]) -> list[Case]:
    touches: dict[int, list[tuple[int, str]]] = defaultdict(list)
    for e in history:
        touches[e.shopper].append((e.item, e.kind))
    later: dict[int, set[int]] = defaultdict(set)
    for e in window:
        later[e.shopper].add(e.item)
    out = []
    for shopper in sorted(later):
        weights = history_weights(touches.get(shopper, []))
        truth = later[shopper] - set(weights)
        if weights and truth:
            out.append(Case(shopper, weights, frozenset(truth)))
    return out


def _r(x: float) -> float:
    return round(float(x), 4)


def ranking_metrics(model: Ranker, evaluated: Sequence[Case], k: int = K) -> dict[str, float]:
    """Precision@k, Recall@k, NDCG@k and hit rate averaged over shoppers, and how many distinct
    products were recommended at all (a model that shows everyone the same ten is less useful)."""
    if not evaluated:
        raise ValueError("no cases to evaluate")
    discounts = 1.0 / np.log2(np.arange(2, k + 2))
    precision, recall, ndcg, hits = [], [], [], []
    shown: set[int] = set()
    for case in evaluated:
        ranked = model.rank(case.history, k)
        shown.update(ranked)
        gains = np.array(
            [1.0 if i in case.truth else 0.0 for i in ranked] + [0.0] * (k - len(ranked))
        )
        found = gains.sum()
        precision.append(found / k)
        recall.append(found / len(case.truth))
        ideal = discounts[: min(k, len(case.truth))].sum()
        ndcg.append(float(gains @ discounts) / ideal)
        hits.append(1.0 if found else 0.0)
    return {
        "precision": _r(np.mean(precision)),
        "recall": _r(np.mean(recall)),
        "ndcg": _r(np.mean(ndcg)),
        "hit_rate": _r(np.mean(hits)),
        "distinct_items": float(len(shown)),
        "shoppers": float(len(evaluated)),
    }


Rating = tuple[int, int, int]  # shopper, product, stars


def ratings(events: Iterable[Event]) -> list[Rating]:
    return [(e.shopper, e.item, e.rating) for e in events if e.rating is not None]


def rmse(predict: Callable[[int, int], float], test: Sequence[Rating]) -> float:
    if not test:
        raise ValueError("no ratings to evaluate")
    errors = [(predict(u, i) - r) ** 2 for u, i, r in test]
    return _r(np.sqrt(np.mean(errors)))
