import json
import shutil
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import __version__
from app.main import create_app
from app.registry import Registry

TRUSTED: dict[str, Any] = {
    "order_value_paisa": 220_000,
    "item_count": 1,
    "zone": "local",
    "account_age_days": 300,
    "is_guest": False,
    "phone_verified": True,
    "prior_completed": 6,
    "prior_failed": 0,
    "address_flags": 0,
    "night_order": False,
}
RISKY = {
    **TRUSTED,
    "order_value_paisa": 1_500_000,
    "zone": "hill",
    "is_guest": True,
    "account_age_days": 0,
    "phone_verified": False,
    "prior_completed": 0,
    "prior_failed": 3,
    "address_flags": 3,
}


def client(directory: Path) -> TestClient:
    return TestClient(create_app(Registry(directory).load()))


def test_health(tmp_path: Path) -> None:
    assert client(tmp_path).get("/health").json() == {"status": "ok", "version": __version__}


def test_no_models_before_training(tmp_path: Path) -> None:
    c = client(tmp_path)
    assert c.get("/v1/models").json() == {"models": []}
    response = c.post("/v1/cod-risk", json=TRUSTED)
    assert response.status_code == 503
    assert response.json() == {"detail": "model_not_loaded"}


def test_models_lists_the_loaded_artifact(trained: dict[str, Any], artifacts: Path) -> None:
    [info] = client(artifacts).get("/v1/models").json()["models"]
    assert info["name"] == "cod_risk"
    assert info["version"] == trained["artifact"].removesuffix(".joblib")


def test_cod_risk_scores_levels_and_explains(artifacts: Path) -> None:
    c = client(artifacts)
    safe = c.post("/v1/cod-risk", json=TRUSTED).json()
    risky = c.post("/v1/cod-risk", json=RISKY).json()
    assert safe["level"] == "low"
    assert risky["level"] in {"medium", "high"}
    assert risky["score"] > safe["score"]
    assert safe["model_version"].startswith("cod_risk-1.0.0-")
    codes = [r["code"] for r in risky["reasons"]]
    assert 1 <= len(codes) <= 3
    assert "previous_failed_deliveries" in codes
    assert all(r["text"] for r in risky["reasons"])


def test_level_follows_the_trained_thresholds(artifacts: Path) -> None:
    meta = json.loads(next(artifacts.glob("*.json")).read_text())
    th = meta["thresholds"]
    out = client(artifacts).post("/v1/cod-risk", json=RISKY).json()
    expected = (
        "high"
        if out["score"] >= th["high"]
        else "medium"
        if out["score"] >= th["medium"]
        else "low"
    )
    assert out["level"] == expected


def test_bad_input_is_rejected(artifacts: Path) -> None:
    c = client(artifacts)
    assert c.post("/v1/cod-risk", json={**TRUSTED, "zone": "remote"}).status_code == 422
    assert c.post("/v1/cod-risk", json={**TRUSTED, "item_count": 0}).status_code == 422
    missing = {k: v for k, v in TRUSTED.items() if k != "is_guest"}
    assert c.post("/v1/cod-risk", json=missing).status_code == 422


def test_registry_loads_the_newest_artifact_of_each_model(artifacts: Path, tmp_path: Path) -> None:
    [meta_path] = artifacts.glob("*.json")
    for stem, when in (
        ("cod_risk-1.0.0-old", "2020-01-01T00:00:00+00:00"),
        ("cod_risk-1.0.0-new", "2030-01-01T00:00:00+00:00"),
    ):
        shutil.copy(meta_path.with_suffix(".joblib"), tmp_path / f"{stem}.joblib")
        meta = json.loads(meta_path.read_text())
        (tmp_path / f"{stem}.json").write_text(json.dumps({**meta, "trained_at": when}))
    loaded = Registry(tmp_path).load().get("cod_risk")
    assert loaded is not None and loaded.version == "cod_risk-1.0.0-new"


def test_registry_skips_broken_or_orphaned_metadata(
    artifacts: Path, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    (tmp_path / "broken.json").write_text("{not json")
    (tmp_path / "orphan.json").write_text(
        json.dumps({"name": "cod_risk", "trained_at": "2030-01-01T00:00:00+00:00"})
    )
    registry = Registry(tmp_path).load()
    assert registry.get("cod_risk") is None
    assert "broken.json" in caplog.text
