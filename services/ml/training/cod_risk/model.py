"""The COD risk model (AGENTS.md 9.2): a random forest, its size chosen on validation data."""

from itertools import product

from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import average_precision_score

from training.cod_risk.data import Split
from training.common.seeds import SEED

# Small grid: tree depth and leaf size are what matter on ten features.
GRID: dict[str, tuple[int | None, ...]] = {
    "max_depth": (6, 10, None),
    "min_samples_leaf": (10, 30, 100),
}
TREES = 300


def _forest(max_depth: int | None, min_samples_leaf: int, trees: int) -> RandomForestClassifier:
    return RandomForestClassifier(
        n_estimators=trees,
        max_depth=max_depth,
        min_samples_leaf=min_samples_leaf,
        random_state=SEED,
        n_jobs=-1,
    )


def fit(
    train: Split,
    validation: Split,
    grid: dict[str, tuple[int | None, ...]] = GRID,
    trees: int = TREES,
) -> tuple[RandomForestClassifier, dict[str, object]]:
    """Fit every grid point on train, keep the best by validation PR-AUC.

    PR-AUC rather than ROC-AUC because risky orders are the minority and are what we must find.
    """
    best: tuple[float, RandomForestClassifier, dict[str, object]] | None = None
    tried: list[dict[str, object]] = []
    for depth, leaf in product(grid["max_depth"], grid["min_samples_leaf"]):
        forest = _forest(depth, int(leaf or 1), trees).fit(train.x, train.y)
        score = float(
            average_precision_score(validation.y, forest.predict_proba(validation.x)[:, 1])
        )
        params: dict[str, object] = {"max_depth": depth, "min_samples_leaf": leaf}
        tried.append({**params, "validation_pr_auc": round(score, 4)})
        if best is None or score > best[0]:
            best = (score, forest, params)
    if best is None:
        raise ValueError("empty hyper-parameter grid")
    return best[1], {"chosen": best[2], "trees": trees, "grid": tried}
