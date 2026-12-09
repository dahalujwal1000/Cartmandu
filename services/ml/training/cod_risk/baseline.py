"""Baseline (AGENTS.md 9.2): logistic regression on the same features."""

from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler

from training.cod_risk.data import Split


def fit(train: Split) -> Pipeline:
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1_000))
    model.fit(train.x, train.y)
    return model
