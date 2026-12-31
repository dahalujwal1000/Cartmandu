"""The 259 products of our own catalogue: descriptions and openly licensed photos."""

import importlib.util
import json
import os
import re
import subprocess
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[4]
CATALOGUE = ROOT / "data" / "catalogue"
# Licences that allow use in a shop. NC and ND do not.
OPEN_LICENCES = ("CC0", "CC BY", "Public domain", "Unsplash License", "Own photo")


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
def catalogue(importer: Any) -> list[Any]:
    _, products = importer.build_records(datetime(2026, 12, 22, tzinfo=UTC))
    return list(products)


@pytest.fixture(scope="module")
def own(catalogue: list[Any]) -> list[Any]:
    return [p for p in catalogue if p.ref.startswith("P")]


def test_every_product_has_a_nepali_name_of_its_own(catalogue: list[Any]) -> None:
    names = {p.ref: p.name_ne or "" for p in catalogue}

    assert len(names) == 759
    shared = [name for name, times in Counter(names.values()).items() if times > 1]
    assert shared == []
    for ref, name in names.items():
        # The shop adds the English name to a shorter one, which is only a kind of product.
        assert len(name.split()) >= 3, (ref, name)
        assert re.search(r"[\u0900-\u097f]", name), (ref, name)
        assert len(name) <= 90, (ref, name)
        assert name == " ".join(name.split()), (ref, name)


def test_a_nepali_name_keeps_the_model(catalogue: list[Any]) -> None:
    """ "Galaxy A15" and "Galaxy A35" must stay apart in Nepali too."""
    by_model = ("phone", "phone_case", "screen_guard", "laptop", "tablet")
    model_number = re.compile(r"\b(?:[A-Z]{1,2}\d+\w*|\d{1,2}[A-Z]\w?|RTX \d+)\b")
    for product in (p for p in catalogue if p.product_type in by_model):
        for model in model_number.findall(product.name_en):
            assert model in product.name_ne, (product.ref, model, product.name_ne)


def test_the_nepali_word_for_the_kind_still_finds_it(catalogue: list[Any]) -> None:
    phone = next(p for p in catalogue if p.ref == "P0001")

    assert "मोबाइल" in phone.name_romanized.split()
    assert "mobail" in phone.name_romanized or "mobile" in phone.name_romanized


def test_a_brand_is_not_a_kind_of_product(catalogue: list[Any]) -> None:
    """Else "honey" finds the toys of Jam & Honey before the honey."""
    lion = next(p for p in catalogue if p.ref == "A0123")

    assert lion.brand == "Jam & Honey"
    assert "honey" not in lion.name_romanized


def test_every_own_product_has_a_description(own: list[Any]) -> None:
    assert len(own) == 259
    for product in own:
        lines = (product.description or "").splitlines()
        assert len(lines) >= 2, product.ref
        assert all(line.strip() for line in lines), product.ref


def test_women_men_and_kids_each_have_enough_to_look_through(own: list[Any]) -> None:
    """The home page sends buyers to these three, so none of their parts may look empty."""
    kids = Counter(p.subcategory_slug for p in own if p.category_slug == "kids-fashion")

    assert kids == {
        "kids-fashion-girls-clothes": 10,
        "kids-fashion-boys-clothes": 10,
        "kids-fashion-baby-clothes": 10,
        "kids-fashion-footwear": 10,
    }
    others = Counter(p.category_slug for p in own)
    assert (others["womens-fashion"], others["mens-fashion"]) == (25, 26)


def test_the_later_products_have_a_photo_of_their_own(own: list[Any]) -> None:
    later = [p for p in own if p.ref > "P0195"]
    photos = [p.images[0]["url"].split("?")[0] for p in later]
    earlier = {i["url"].split("?")[0] for p in own if p.ref <= "P0195" for i in p.images}

    assert len(photos) == len(set(photos)) == 64
    assert not set(photos) & earlier


def test_every_own_photo_has_an_open_licence_and_a_credit(own: list[Any]) -> None:
    images = json.loads((CATALOGUE / "images.json").read_text(encoding="utf-8"))

    for ref, image in images.items():
        assert image["license"].startswith(OPEN_LICENCES), ref
        assert "NC" not in image["license"] and "ND" not in image["license"], ref
    for product in own:
        for image in (i for i in product.images if i["source"] != "own"):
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


def test_deploy_package_carries_every_file_the_import_reads(tmp_path: Path) -> None:
    importer_source = (ROOT / "scripts" / "import_catalogue.py").read_text(encoding="utf-8")
    needed = set(re.findall(r'"(\w+\.json)"', importer_source))
    package = (ROOT / "infra" / "railway" / "package.sh").read_text(encoding="utf-8")
    copy = re.search(r"^cp data/catalogue/.+$", package, re.MULTILINE)
    assert copy and "goes_with.json" in needed

    (tmp_path / "data" / "catalogue").mkdir(parents=True)
    subprocess.run(  # noqa: S603 - one line of this repository's own script
        ["bash", "-c", copy.group()],  # noqa: S607 - as in the script's first line
        cwd=ROOT,
        env=os.environ | {"web": str(tmp_path)},
        check=True,
    )

    packed = {file.name for file in (tmp_path / "data" / "catalogue").iterdir()}
    assert needed <= packed
