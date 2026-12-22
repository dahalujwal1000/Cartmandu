"""The 195 products of our own catalogue: descriptions and openly licensed photos."""

import importlib.util
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[4]
CATALOGUE = ROOT / "data" / "catalogue"
# Licences that allow use in a shop. NC and ND do not.
OPEN_LICENCES = ("CC0", "CC BY", "Public domain", "Unsplash License")


@pytest.fixture(scope="module")
def importer() -> Any:
    script = ROOT / "scripts" / "import_catalogue.py"
    if not script.exists():
        pytest.skip("scripts/ is not part of the API image")
    spec = importlib.util.spec_from_file_location("import_catalogue_details", script)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def own(importer: Any) -> list[Any]:
    _, products = importer.build_records(datetime(2026, 12, 22, tzinfo=UTC))
    return [p for p in products if p.ref.startswith("P")]


def test_every_own_product_has_a_description(own: list[Any]) -> None:
    assert len(own) == 195
    for product in own:
        lines = (product.description or "").splitlines()
        assert len(lines) >= 2, product.ref
        assert all(line.strip() for line in lines), product.ref


def test_every_own_photo_has_an_open_licence_and_a_credit(own: list[Any]) -> None:
    images = json.loads((CATALOGUE / "images.json").read_text(encoding="utf-8"))

    for ref, image in images.items():
        assert image["license"].startswith(OPEN_LICENCES), ref
        assert "NC" not in image["license"] and "ND" not in image["license"], ref
    for product in own:
        for image in product.images:
            assert image["credit_name"] and image["credit_url"], product.ref


def test_commons_photo_credit_names_the_licence_and_links_to_the_file(importer: Any) -> None:
    entry = importer.image_entry(
        {
            "source": "commons",
            "url": "https://upload.wikimedia.org/a-960.jpg",
            "thumb": "https://upload.wikimedia.org/a-330.jpg",
            "alt": "Rice cooker",
            "photographer": "A. Person",
            "photo_url": "https://commons.wikimedia.org/wiki/File:A.jpg",
            "license": "CC BY-SA 4.0",
            "exact": True,
        }
    )

    assert entry["source"] == "commons-exact"
    assert entry["credit_name"] == "A. Person, CC BY-SA 4.0"
    assert entry["credit_url"] == "https://commons.wikimedia.org/wiki/File:A.jpg"


def test_commons_photos_are_served_by_the_shop_and_on_disk_once_fetched() -> None:
    images = json.loads((CATALOGUE / "images.json").read_text(encoding="utf-8"))
    commons = {ref: i for ref, i in images.items() if i.get("source") == "commons"}
    folder = ROOT / "apps" / "web" / "public" / "catalogue" / "commons"

    assert commons
    for ref, image in commons.items():
        assert image["url"].startswith("/catalogue/commons/"), ref
        assert image["thumb"].endswith("-480.webp"), ref
    if not any(folder.glob("*.webp")):
        pytest.skip("Commons photos are not committed; fetch them with `make commons-photos`")
    for ref, image in commons.items():
        assert (folder / Path(image["url"]).name).is_file(), ref
        assert (folder / Path(image["thumb"]).name).is_file(), ref


def test_deploy_package_carries_every_catalogue_file() -> None:
    script = (ROOT / "infra" / "railway" / "package.sh").read_text(encoding="utf-8")

    for name in ("descriptions", "images", "products", "products_abo", "sellers"):
        assert name in script
