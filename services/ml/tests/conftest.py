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
