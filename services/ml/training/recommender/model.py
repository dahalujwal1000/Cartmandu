"""Build the two similarity matrices and tune the hybrid on validation data (AGENTS.md 9.2).

- Content: TF-IDF over each product's words, cosine similarity between products.
- Together: item-based collaborative filtering, the cosine similarity of two products' columns in
  the shopper-by-product matrix, shrunk towards zero when few shoppers touched both (a pair seen
  twice should not count as much as a pair seen two hundred times).
"""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer

from app.recommender import KIND_WEIGHT, Hybrid
from training.recommender.baseline import Biases
from training.recommender.evaluate import Case, ranking_metrics
from training.synthetic.shoppers import Event

ALPHAS = tuple(round(a / 10, 1) for a in range(11))  # 0 is text only, 1 is behaviour only
SHRINKS = (0.0, 5.0, 20.0)
TUNE_ON = "ndcg"


def content_similarity(texts: Sequence[str]) -> NDArray[np.float32]:
    tfidf = TfidfVectorizer(sublinear_tf=True, ngram_range=(1, 2), min_df=1, stop_words="english")
    m = tfidf.fit_transform(texts)
    sim: NDArray[np.float32] = (m @ m.T).toarray().astype(np.float32)  # unit rows: cosine
    np.fill_diagonal(sim, 0.0)
    return sim


def interactions(events: Iterable[Event], n_items: int) -> sparse.csr_matrix:
    """Shopper-by-product matrix of log(1 + summed touch weights)."""
    rows, cols, vals = [], [], []
    for e in events:
        rows.append(e.shopper)
        cols.append(e.item)
        vals.append(KIND_WEIGHT[e.kind])
    n_users = max(rows, default=-1) + 1
    m = sparse.csr_matrix((vals, (rows, cols)), shape=(n_users, n_items), dtype=np.float64)
    m.sum_duplicates()
    m.data = np.log1p(m.data)
    return m


def together_similarity(
    events: Iterable[Event], n_items: int, shrink: float
) -> NDArray[np.float32]:
    r = interactions(events, n_items)
    gram = (r.T @ r).toarray()
    norms = np.sqrt(np.diag(gram))
    norms[norms == 0] = 1.0
    sim = gram / np.outer(norms, norms)
    if shrink > 0:
        touched = r.copy()
        touched.data = np.ones_like(touched.data)
        both = (touched.T @ touched).toarray()
        sim *= both / (both + shrink)
    np.fill_diagonal(sim, 0.0)
    result: NDArray[np.float32] = sim.astype(np.float32)
    return result


def fit(
    slugs: Sequence[str],
    content: NDArray[np.float32],
    train: Sequence[Event],
    validation: Sequence[Case],
    alphas: Sequence[float] = ALPHAS,
    shrinks: Sequence[float] = SHRINKS,
) -> tuple[Hybrid, dict[str, Any]]:
    """Every alpha and shrink scored on validation; the best NDCG@10 wins."""
    if not alphas or not shrinks:
        raise ValueError("the search needs at least one alpha and one shrink")
    tried: list[dict[str, Any]] = []
    for shrink in shrinks:
        together = together_similarity(train, len(slugs), shrink)
        for alpha in alphas:
            m = ranking_metrics(Hybrid(slugs, content, together, alpha), validation)
            tried.append({"alpha": alpha, "shrink": shrink, **m})
    best = max(tried, key=lambda t: t[TUNE_ON])  # the first of equals: the smaller alpha, shrink
    alpha, shrink = float(best["alpha"]), float(best["shrink"])
    chosen = Hybrid(slugs, content, together_similarity(train, len(slugs), shrink), alpha)
    search = {
        "tuned_on": f"validation {TUNE_ON}@10",
        "chosen": {"alpha": alpha, "shrink": shrink},
        "tried": tried,
    }
    return chosen, search


class ItemNeighbours:
    """Star ratings from item-based collaborative filtering: the baseline, corrected by how the
    shopper rated the products most like this one (the `together` similarity), relative to the
    baseline for those products. Falls back to the baseline when they rated nothing similar."""

    def __init__(
        self,
        biases: Biases,
        together: NDArray[np.float32],
        train: Sequence[tuple[int, int, int]],
        neighbours: int = 20,
        damping: float = 0.0,
    ) -> None:
        self.biases = biases
        self.together = together
        self.neighbours = neighbours
        self.damping = (
            damping  # pseudo-similarity added to the weights: few, weak neighbours lift less
        )
        self.rated: dict[int, dict[int, int]] = defaultdict(dict)
        for u, i, r in train:
            self.rated[u][i] = r

    def predict(self, user: int, item: int) -> float:
        base = self.biases.predict(user, item)
        mine = [(j, r) for j, r in self.rated.get(user, {}).items() if j != item]
        sims = [(float(self.together[item, j]), j, r) for j, r in mine]
        sims = sorted((s for s in sims if s[0] > 0), reverse=True)[: self.neighbours]
        if not sims:
            return base
        weight = sum(s for s, _, _ in sims)
        lift = sum(s * (r - self.biases.predict(user, j)) for s, j, r in sims) / (
            weight + self.damping
        )
        return base + lift
