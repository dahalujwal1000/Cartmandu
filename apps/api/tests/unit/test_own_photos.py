"""The owner's own product photos (scripts/add_own_photos.py)."""

import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
GPS_TAG = 0x8825


def load(name: str) -> Any:
    script = ROOT / "scripts" / f"{name}.py"
    if not script.parent.exists():
        pytest.skip("scripts/ is not part of the API image")
    spec = importlib.util.spec_from_file_location(name, script)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def shop(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    """The script, working on a small catalogue of its own."""
    module = load("add_own_photos")
    catalogue = tmp_path / "catalogue"
    catalogue.mkdir()
    (catalogue / "products.json").write_text(
        json.dumps([{"product_id": "P0186", "title": "Bhadgaunle Kalo Topi"}]), encoding="utf-8"
    )
    (catalogue / "images.json").write_text(
        json.dumps({"P0186": {"source": "commons"}}), encoding="utf-8"
    )
    monkeypatch.setattr(module, "CATALOGUE", catalogue)
    monkeypatch.setattr(module, "PUBLIC", tmp_path / "public")
    return module


def phone_photo(path: Path, size: tuple[int, int] = (1600, 1200)) -> Path:
    exif = Image.Exif()
    exif[GPS_TAG] = {1: "N", 2: (27.0, 40.0, 20.0)}
    Image.new("RGB", size, "black").save(path, exif=exif)
    return path


def test_own_photos_replace_the_stand_in_and_lose_their_location(shop: Any, tmp_path: Path) -> None:
    photos = [phone_photo(tmp_path / "a.jpg"), phone_photo(tmp_path / "b.jpg")]

    shop.add("P0186", photos)

    record = json.loads((shop.CATALOGUE / "images.json").read_text(encoding="utf-8"))["P0186"]
    assert record["source"] == "own"
    names = [p["url"] for p in record["photos"]]
    assert [name.rsplit("-", 1)[0] for name in names] == [
        "/catalogue/own/P0186-1",
        "/catalogue/own/P0186-2",
    ]
    for photo in record["photos"]:
        for key, longest in (("url", 960), ("thumb", 480)):
            with Image.open(shop.PUBLIC / photo[key].lstrip("/")) as saved:
                assert max(saved.size) == longest
                assert not saved.getexif()


def test_a_new_photo_gets_a_new_address_and_the_old_file_goes(shop: Any, tmp_path: Path) -> None:
    """Browsers keep a photo for 30 days, so the same address would go on showing the old one."""

    def address() -> str:
        images = json.loads((shop.CATALOGUE / "images.json").read_text(encoding="utf-8"))
        return str(images["P0186"]["photos"][0]["url"])

    shop.add("P0186", [phone_photo(tmp_path / "a.jpg")])
    first = address()
    Image.new("RGB", (1600, 1200), "red").save(tmp_path / "b.jpg")
    shop.add("P0186", [tmp_path / "b.jpg"])

    assert address() != first
    assert len(list((shop.PUBLIC / "catalogue" / "own").glob("*.webp"))) == 2


def test_a_see_through_background_becomes_white(shop: Any, tmp_path: Path) -> None:
    Image.new("RGBA", (1200, 1200), (0, 0, 0, 0)).save(tmp_path / "cut-out.png")

    shop.add("P0186", [tmp_path / "cut-out.png"])

    saved = next((shop.PUBLIC / "catalogue" / "own").glob("*-480.webp"))
    with Image.open(saved) as photo:
        assert min(photo.convert("RGB").getpixel((0, 0))) > 250


def test_a_photo_with_too_many_pixels_is_refused_by_name(
    shop: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 1000)

    with pytest.raises(ValueError, match=r"a\.jpg has too many pixels"):
        shop.add("P0186", [phone_photo(tmp_path / "a.jpg")])


@pytest.mark.parametrize(
    ("ref", "size", "message"),
    [("P9999", (1600, 1200), "P9999"), ("P0186", (300, 200), "too small")],
)
def test_a_wrong_product_or_a_small_photo_changes_nothing(
    shop: Any, tmp_path: Path, ref: str, size: tuple[int, int], message: str
) -> None:
    before = (shop.CATALOGUE / "images.json").read_text(encoding="utf-8")

    with pytest.raises(ValueError, match=message):
        shop.add(ref, [phone_photo(tmp_path / "a.jpg", size)])

    assert (shop.CATALOGUE / "images.json").read_text(encoding="utf-8") == before
    assert not shop.PUBLIC.exists()


def test_a_file_that_is_no_photo_is_named_in_the_message(shop: Any, tmp_path: Path) -> None:
    wrong = tmp_path / "note.jpg"
    wrong.write_text("hello", encoding="utf-8")

    with pytest.raises(ValueError, match=r"note\.jpg"):
        shop.add("P0186", [wrong])


def test_the_import_shows_every_own_photo_without_a_stand_in_credit() -> None:
    record = {
        "source": "own",
        "alt": "Bhadgaunle Kalo Topi",
        "photos": [
            {"url": f"/catalogue/own/P0186-{n}.webp", "thumb": f"/catalogue/own/P0186-{n}-480.webp"}
            for n in (1, 2)
        ],
    }

    entries = load("import_catalogue").image_entries(record)

    assert [e["url"] for e in entries] == [p["url"] for p in record["photos"]]  # type: ignore[index]
    assert all(e["source"] == "own" and e["credit_name"] is None for e in entries)


def test_the_attribution_lists_own_photos_without_a_link(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    module = load("fetch_unsplash_images")
    monkeypatch.setattr(module, "ATTRIBUTION", tmp_path / "ATTRIBUTION.md")

    module.write_attribution(
        {"P0186": {"source": "own", "photos": [], "alt": "Topi"}},
        [{"product_id": "P0186", "title": "Topi"}],
    )

    text = (tmp_path / "ATTRIBUTION.md").read_text(encoding="utf-8")
    assert "| P0186 Topi (exact) | own photo | Cartmandu |" in text
