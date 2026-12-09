"""The hybrid recommender, shared by training and the service so the two cannot drift.

Each product a shopper touched (viewed, put in the cart, bought) votes for other products in two
ways: products shoppers interacted with together ("chosen together", item-based collaborative
filtering) and products with similar text ("similar", TF-IDF). The two votes are scaled to the
same range and mixed: `alpha` of the first, the rest of the second, with `alpha` tuned on
validation data.

The reason shown with each recommendation is the product that contributed most to its score,
and whichever of the two votes contributed more names the kind of reason (AGENTS.md 9.4).
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray

# How much each kind of interaction counts. A purchase says more than a passing view.
KIND_WEIGHT: dict[str, float] = {"view": 1.0, "cart": 2.0, "purchase": 3.0}
ReasonCode = Literal["chosen_together", "similar"]
REASONS: dict[ReasonCode, str] = {
    "chosen_together": "Shoppers who chose {because} also chose this",
    "similar": "Similar to {because}",
}


@dataclass(frozen=True)
class Recommendation:
    item: int
    score: float
    reason: ReasonCode
    because: int  # the product behind the reason


def history_weights(touches: Iterable[tuple[int, str]]) -> dict[int, float]:
    """Sum the weight of every touch per product."""
    weights: dict[int, float] = {}
    for item, kind in touches:
        weights[item] = weights.get(item, 0.0) + KIND_WEIGHT[kind]
    return weights


def _scaled(m: NDArray[np.floating[Any]]) -> tuple[NDArray[np.float64], float]:
    total = m.sum(axis=0).astype(np.float64)
    top = float(total.max()) if total.size else 0.0
    return total, (1.0 / top if top > 0 else 0.0)


class Hybrid:
    def __init__(
        self,
        slugs: Sequence[str],
        content: NDArray[np.float32],
        together: NDArray[np.float32],
        alpha: float,
    ) -> None:
        if content.shape != (len(slugs), len(slugs)) or together.shape != content.shape:
            raise ValueError("similarity matrices must be square and match the products")
        self.slugs = list(slugs)
        self.index = {s: i for i, s in enumerate(self.slugs)}
        self.content = content
        self.together = together
        self.alpha = alpha

    def scores(self, weights: dict[int, float]) -> NDArray[np.float64]:
        seeds = np.fromiter(weights, dtype=int)
        w = np.fromiter(weights.values(), dtype=float)[:, None]
        cf, cf_scale = _scaled(w * self.together[seeds])
        ct, ct_scale = _scaled(w * self.content[seeds])
        result: NDArray[np.float64] = self.alpha * cf * cf_scale + (1 - self.alpha) * ct * ct_scale
        return result

    def rank(self, weights: dict[int, float], k: int, exclude: Iterable[int] = ()) -> list[int]:
        """The top k products, best first, leaving out the history and `exclude`."""
        if not weights:
            return []
        scores = self.scores(weights)
        scores[list(weights)] = -np.inf
        scores[list(exclude)] = -np.inf
        top = np.argsort(-scores, kind="stable")[:k]
        return [int(i) for i in top if scores[i] > 0]

    def recommend(
        self, weights: dict[int, float], k: int, exclude: Iterable[int] = ()
    ) -> list[Recommendation]:
        """`rank`, with each product's score and the reason behind it."""
        top = self.rank(weights, k, exclude)
        if not top:
            return []
        seeds = np.fromiter(weights, dtype=int)
        w = np.fromiter(weights.values(), dtype=float)[:, None]
        cf_part = w * self.together[seeds]
        ct_part = w * self.content[seeds]
        _, cf_scale = _scaled(cf_part)
        _, ct_scale = _scaled(ct_part)
        cf_part = self.alpha * cf_scale * cf_part[:, top]
        ct_part = (1 - self.alpha) * ct_scale * ct_part[:, top]
        total = cf_part + ct_part
        out = []
        for col, item in enumerate(top):
            seed = int(np.argmax(total[:, col]))
            reason: ReasonCode = (
                "chosen_together" if cf_part[seed, col] >= ct_part[seed, col] else "similar"
            )
            out.append(Recommendation(item, float(total[:, col].sum()), reason, int(seeds[seed])))
        return out
