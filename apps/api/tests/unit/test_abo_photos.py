"""Which photos an Amazon Berkeley Objects product gets (scripts/build_abo_catalogue.py)."""

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

import pytest

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "build_abo_catalogue.py"


@pytest.fixture(scope="module")
def builder() -> ModuleType:
    spec = importlib.util.spec_from_file_location("build_abo_catalogue", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # its dataclasses look their own module up
    spec.loader.exec_module(module)
    return module


def sizes(*names: str, px: int = 1000) -> dict[str, tuple[int, int, str]]:
    return {name: (px, px, f"aa/{name}.jpg") for name in names}


def test_the_main_photo_comes_first_then_the_sellers_order(builder: ModuleType) -> None:
    dims = sizes("back", "front", "side")

    photos = builder.pick_photos("front", ["side", "back"], dims, skip=())

    assert photos == ["aa/front.jpg", "aa/side.jpg", "aa/back.jpg"]


def test_a_product_gets_at_most_five_photos(builder: ModuleType) -> None:
    others = [f"p{n}" for n in range(9)]

    photos = builder.pick_photos("main", others, sizes("main", *others), skip=())

    assert photos == ["aa/main.jpg", "aa/p0.jpg", "aa/p1.jpg", "aa/p2.jpg", "aa/p3.jpg"]


def test_a_skipped_photo_leaves_room_for_the_next_one(builder: ModuleType) -> None:
    others = ["advert", "a", "b", "c", "d"]

    photos = builder.pick_photos(
        "main", others, sizes("main", *others), skip={"aa/advert.jpg": "advert"}
    )

    assert photos == ["aa/main.jpg", "aa/a.jpg", "aa/b.jpg", "aa/c.jpg", "aa/d.jpg"]


def test_small_unknown_and_repeated_photos_are_left_out(builder: ModuleType) -> None:
    dims = sizes("main", "side") | sizes("tiny", px=500) | {"wide": (1500, 400, "aa/wide.jpg")}

    photos = builder.pick_photos(
        "main", ["main", "side", "side", "tiny", "not-in-the-dataset", "wide"], dims, skip=()
    )

    assert photos == ["aa/main.jpg", "aa/side.jpg", "aa/wide.jpg"]
