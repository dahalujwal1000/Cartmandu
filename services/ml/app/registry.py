"""Loads the newest artifact of each model from the artifacts folder (built by `make train`).

Artifacts are joblib files, so they run code when loaded: only ever load files this project
built. The folder is mounted read-only into the container and never takes uploads.
"""

import json
import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib

from app.schemas import ModelInfo

log = logging.getLogger(__name__)
DEFAULT_DIR = Path(__file__).resolve().parent.parent / "artifacts"


@dataclass(frozen=True)
class Loaded:
    name: str
    version: str  # the artifact's file stem: model, version and build date and hash
    trained_at: str
    meta: dict[str, Any]
    model: Any


class Registry:
    def __init__(self, directory: Path) -> None:
        self.directory = directory
        self._models: dict[str, Loaded] = {}

    def load(self) -> "Registry":
        newest: dict[str, tuple[str, Path]] = {}
        for meta_path in sorted(self.directory.glob("*.json")):
            try:
                meta = json.loads(meta_path.read_text())
                name, trained_at = str(meta["name"]), str(meta["trained_at"])
            except (OSError, ValueError, KeyError):
                log.warning("Skipping unreadable model metadata %s", meta_path.name)
                continue
            if not meta_path.with_suffix(".joblib").exists():
                continue
            if name not in newest or trained_at > newest[name][0]:
                newest[name] = (trained_at, meta_path)
        for name, (trained_at, meta_path) in newest.items():
            bundle = joblib.load(meta_path.with_suffix(".joblib"))
            model = bundle.pop("model")
            self._models[name] = Loaded(name, meta_path.stem, trained_at, bundle, model)
            log.info("Loaded model %s", meta_path.stem)
        return self

    def get(self, name: str) -> Loaded | None:
        return self._models.get(name)

    def info(self) -> list[ModelInfo]:
        return [
            ModelInfo(
                name=m.name,
                version=m.version,
                trained_at=m.trained_at,
                run_id=m.meta.get("run_id"),
                label=m.meta.get("label"),
                test=_numbers(m.meta.get("test")),
                baseline_test=_numbers(m.meta.get("baseline_test")),
            )
            for m in sorted(self._models.values(), key=lambda m: m.name)
        ]


def _numbers(values: object) -> dict[str, float]:
    if not isinstance(values, dict):
        return {}
    return {
        str(k): float(v)
        for k, v in values.items()
        if isinstance(v, int | float) and not isinstance(v, bool)
    }


def from_environment() -> Registry:
    return Registry(Path(os.environ.get("ML_ARTIFACTS_DIR", DEFAULT_DIR))).load()
