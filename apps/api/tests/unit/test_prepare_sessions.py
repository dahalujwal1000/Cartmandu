"""The usability preparation must never reach a shop that is not on this computer."""

import importlib.util
import sys
from pathlib import Path
from typing import Any

import pytest

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "prepare_sessions.py"


@pytest.fixture(scope="module")
def script() -> Any:
    if not SCRIPT.parent.exists():
        pytest.skip("scripts/ is not part of the API image")
    spec = importlib.util.spec_from_file_location("prepare_sessions", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize("address", ["http://localhost:5173", "http://127.0.0.1:5173/"])
def test_a_shop_on_this_computer_is_accepted(script: Any, address: str) -> None:
    assert script.local_address(address) == address.rstrip("/")


@pytest.mark.parametrize(
    "address",
    [
        "https://shop.example.com",
        "http://localhost.example.com",
        "http://localhost@shop.example.com",
        "http://192.168.1.20:5173",
        "http://localhost:5173/other",
        "localhost:5173",
    ],
)
def test_every_other_address_is_refused(script: Any, address: str) -> None:
    with pytest.raises(SystemExit, match="not a local shop"):
        script.local_address(address)
