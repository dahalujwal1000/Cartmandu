"""The baseline (AGENTS.md 9.2): TF-IDF over the words and a logistic regression. It reads only
the review, never how it was posted."""

from typing import Any

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

from training.common.seeds import SEED
from training.review_fraud.data import Split


def words() -> TfidfVectorizer:
    return TfidfVectorizer(sublinear_tf=True, ngram_range=(1, 2), min_df=2, max_features=20_000)


def fit(train: Split) -> Any:
    lr = LogisticRegression(max_iter=2_000, class_weight="balanced", random_state=SEED)
    return make_pipeline(words(), lr).fit([f.text for f in train.facts], train.y)
