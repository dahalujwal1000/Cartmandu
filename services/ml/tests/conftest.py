"""A small COD risk model trained once per test session in a temporary folder, so the service
tests never depend on `make train` having been run."""

from pathlib import Path
from typing import Any

import pytest

from training.cod_risk import train
from training.cod_risk.data import load
from training.synthetic.cod_orders import Rules

SMALL = Rules(buyers=1_500, orders=6_000)


@pytest.fixture(scope="session")
def trained(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    root = tmp_path_factory.mktemp("ml")
    (root / "artifacts").mkdir()
    out = train.run(load(SMALL), root, {"max_depth": (6,), "min_samples_leaf": (20,)}, 40, (1, 2))
    return {"root": root, **out}


@pytest.fixture
def artifacts(trained: dict[str, Any]) -> Path:
    root: Path = trained["root"]
    return root / "artifacts"


@pytest.fixture(scope="session")
def recommender(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    """A small recommender over the real catalogue, in its own folder."""
    from training.recommender import train as rec_train
    from training.recommender.data import load as rec_load
    from training.synthetic.shoppers import ShopperRules

    root = tmp_path_factory.mktemp("ml-rec")
    (root / "artifacts").mkdir()
    data = rec_load(ShopperRules(shoppers=800))
    out = rec_train.run(data, root, (0.0, 0.5, 1.0), (5.0,), (1, 2))
    return {**out, "root": root, "dataset": data}
