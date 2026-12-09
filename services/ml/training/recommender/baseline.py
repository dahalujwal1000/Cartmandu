"""The popularity baselines the hybrid has to beat (AGENTS.md 9.2).

- Popular: the most touched products overall, the same list for everyone.
- Popular in your subcategories: the most touched products of the subcategories a shopper
  touched most. This is what the API falls back to when the model is unavailable (AGENTS.md 9.5),
  so the report shows how good the fallback is.
"""

from collections import defaultdict
from collections.abc import Iterable, Sequence

import numpy as np
from numpy.typing import NDArray

from app.recommender import KIND_WEIGHT
from training.synthetic.shoppers import Event


def popularity(events: Iterable[Event], n_items: int) -> NDArray[np.float64]:
    """Weighted touches per product: distinct shoppers count, repeat visits do not pile up."""
    touched: dict[tuple[int, int], float] = {}
    for e in events:
        key = (e.shopper, e.item)
        touched[key] = max(touched.get(key, 0.0), KIND_WEIGHT[e.kind])
    pop = np.zeros(n_items)
    for (_, item), w in touched.items():
        pop[item] += w
    return pop


class Popular:
    def __init__(self, pop: NDArray[np.float64]) -> None:
        self.order = [int(i) for i in np.argsort(-pop, kind="stable")]

    def rank(self, weights: dict[int, float], k: int, exclude: Iterable[int] = ()) -> list[int]:
        skip = set(weights) | set(exclude)
        return [i for i in self.order if i not in skip][:k]


class PopularInGroup:
    def __init__(self, pop: NDArray[np.float64], groups: Sequence[str]) -> None:
        self.groups = list(groups)
        by_group: dict[str, list[int]] = defaultdict(list)
        for i in np.argsort(-pop, kind="stable"):
            by_group[self.groups[int(i)]].append(int(i))
        self.by_group = dict(by_group)
        self.overall = Popular(pop)

    def rank(self, weights: dict[int, float], k: int, exclude: Iterable[int] = ()) -> list[int]:
        skip = set(weights) | set(exclude)
        share: dict[str, float] = defaultdict(float)
        for item, w in weights.items():
            share[self.groups[item]] += w
        out: list[int] = []
        for group in sorted(share, key=lambda g: -share[g]):
            out += [i for i in self.by_group[group] if i not in skip and i not in out]
            if len(out) >= k:
                return out[:k]
        out += [
            i
            for i in self.overall.rank({}, k + len(skip) + len(out))
            if i not in skip and i not in out
        ]
        return out[:k]


class Biases:
    """Star-rating baseline: the average rating, plus how this shopper and this product differ
    from it, each shrunk towards zero when there are few ratings (`shrink` pseudo-ratings)."""

    def __init__(self, train: Sequence[tuple[int, int, int]], shrink: float = 10.0) -> None:
        if not train:
            raise ValueError("no ratings to learn from")
        self.mean = float(np.mean([r for _, _, r in train]))
        item_sum: dict[int, float] = defaultdict(float)
        item_n: dict[int, int] = defaultdict(int)
        for _, i, r in train:
            item_sum[i] += r - self.mean
            item_n[i] += 1
        self.item = {i: item_sum[i] / (shrink + item_n[i]) for i in item_sum}
        user_sum: dict[int, float] = defaultdict(float)
        user_n: dict[int, int] = defaultdict(int)
        for u, i, r in train:
            user_sum[u] += r - self.mean - self.item[i]
            user_n[u] += 1
        self.user = {u: user_sum[u] / (shrink + user_n[u]) for u in user_sum}

    def predict(self, user: int, item: int) -> float:
        return self.mean + self.user.get(user, 0.0) + self.item.get(item, 0.0)
