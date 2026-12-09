"""The detector (AGENTS.md 9.2): the baseline's TF-IDF words plus reviewer-behaviour features
(burst posting, duplicate text, rating deviation, account age, time since delivery, how much of
a reviewer's activity goes to one seller), in one logistic regression so every flag can be read
straight off its weights. The regularisation strength is chosen on validation PR-AUC.
"""

from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score

from app.review_fraud import ReviewFacts, ReviewFraudModel, behaviour_row
from training.common.seeds import SEED
from training.review_fraud.baseline import words
from training.review_fraud.data import Split

C_GRID = (0.3, 1.0, 3.0, 10.0)


def _chars(train: Split) -> TfidfVectorizer:
    v = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=2, sublinear_tf=True)
    return v.fit([f.text for f in train.facts])


def _behaviour(facts: list[ReviewFacts], chars: TfidfVectorizer) -> NDArray[np.float64]:
    """Behaviour rows for many reviews. Same numbers as `max_similarity` in the service, but
    each distinct text is turned into n-grams once (the same texts recur in many comparisons)."""
    texts = sorted({f.text for f in facts} | {t for f in facts for t in f.recent_texts})
    index = {t: i for i, t in enumerate(texts)}
    m = sparse.csr_matrix(chars.transform(texts))
    rows = []
    for f in facts:
        sim = 0.0
        if f.recent_texts:
            others = m[[index[t] for t in f.recent_texts]]
            sim = float(np.clip((others @ m[index[f.text]].T).toarray().max(), 0.0, 1.0))
        rows.append(behaviour_row(f, sim))
    return np.array(rows)


def fit(
    train: Split, validation: Split, c_grid: tuple[float, ...] = C_GRID
) -> tuple[ReviewFraudModel, dict[str, Any]]:
    if not c_grid:
        raise ValueError("the search needs at least one C")
    vec = words().fit([f.text for f in train.facts])
    chars = _chars(train)
    b_train = _behaviour(train.facts, chars)
    mean, scale = b_train.mean(axis=0), b_train.std(axis=0)
    scale[scale == 0] = 1.0

    def design(split: Split, b: NDArray[np.float64] | None = None) -> Any:
        b = b if b is not None else _behaviour(split.facts, chars)
        return sparse.hstack(
            [vec.transform([f.text for f in split.facts]), (b - mean) / scale]
        ).tocsr()

    x_train, x_val = design(train, b_train), design(validation)
    tried = []
    for c in c_grid:
        lr = LogisticRegression(C=c, max_iter=5_000, class_weight="balanced", random_state=SEED)
        lr.fit(x_train, train.y)
        ap = float(average_precision_score(validation.y, lr.predict_proba(x_val)[:, 1]))
        tried.append({"C": c, "validation_pr_auc": round(ap, 4), "lr": lr})
    best = max(tried, key=lambda t: t["validation_pr_auc"])
    lr = best["lr"]
    n_words = len(vec.vocabulary_)
    coef = lr.coef_.ravel()
    text_coef, behaviour_coef = coef[:n_words], coef[n_words:]
    text_offset = float(np.mean(x_train[:, :n_words] @ text_coef))
    model = ReviewFraudModel(
        words=vec,
        chars=chars,
        mean=mean,
        scale=scale,
        text_coef=text_coef,
        behaviour_coef=behaviour_coef,
        intercept=float(lr.intercept_[0]),
        text_offset=text_offset,
        threshold=0.5,  # replaced by the validation-tuned threshold in train.py
    )
    search = {
        "tuned_on": "validation PR-AUC",
        "chosen": {"C": best["C"]},
        "tried": [{k: v for k, v in t.items() if k != "lr"} for t in tried],
    }
    return model, search
