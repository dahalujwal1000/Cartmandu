"""The committed catalogue files load cleanly through scripts/import_catalogue.py (`make seed`).

No database: this checks the data itself, so a bad rebuild of products_abo.json (duplicate
slugs, unknown sellers, missing photos, impossible prices) fails CI instead of `make seed`.
"""

import importlib.util
import json
import re
from datetime import UTC, datetime
from pathlib import Path
from types import ModuleType
from typing import Any, get_args

import pytest

from app.modules.catalog.schemas import Festival
from app.modules.catalog.sizes import in_size_order
from app.modules.festival.shelves import SHELVES

ROOT = Path(__file__).resolve().parents[4]
CATALOGUE = ROOT / "data" / "catalogue"
PUBLIC = ROOT / "apps" / "web" / "public"


def load_script() -> ModuleType:
    spec = importlib.util.spec_from_file_location(
        "import_catalogue", ROOT / "scripts" / "import_catalogue.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def abo() -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = json.loads(
        (CATALOGUE / "products_abo.json").read_text(encoding="utf-8")
    )
    return data


@pytest.fixture(scope="module")
def records() -> tuple[list[Any], list[Any]]:
    sellers, products = load_script().build_records(datetime.now(UTC))
    return sellers, products


def test_every_product_has_a_unique_ref_sku_and_slug(records: tuple[list[Any], list[Any]]) -> None:
    _, products = records

    assert len(products) >= 600  # 259 hand-written plus about 500 from ABO
    for field in ("ref", "sku", "slug"):
        values = [getattr(p, field) for p in products]
        assert len(values) == len(set(values)), f"duplicate {field}"
    assert all(len(p.ref) <= 20 and len(p.slug) <= 160 for p in products)  # column sizes


def test_offers_name_real_sellers_and_whole_paisa(records: tuple[list[Any], list[Any]]) -> None:
    sellers, products = records
    seller_refs = {s.ref for s in sellers}

    for p in products:
        assert p.offers, p.ref
        for o in p.offers:
            assert o.seller_ref in seller_refs
            assert isinstance(o.price_paisa, int) and o.price_paisa > 0
            assert o.price_history[-1][1] == o.price_paisa  # history ends at today's price
        if p.mrp_paisa is not None:
            assert p.mrp_paisa >= min(o.price_paisa for o in p.offers) * 0.9


def test_abo_products_carry_details_and_credit(
    abo: list[dict[str, Any]], records: tuple[list[Any], list[Any]]
) -> None:
    _, products = records
    by_ref = {p.ref: p for p in products}

    for item in abo:
        record = by_ref[item["product_id"]]
        assert record.description and len(record.description.splitlines()) >= 2
        assert "amazon" not in record.description.lower()
        for image in record.images:
            assert image["source"] == "abo" and image["credit_name"] == "Amazon.com"
            assert image["url"].startswith("/catalogue/abo/")
            assert image["thumb"] == image["url"].replace(".webp", "-480.webp")
        # No seller asks more than the printed MRP.
        assert record.mrp_paisa is not None
        assert all(o.price_paisa <= record.mrp_paisa for o in record.offers), record.ref


def test_abo_photos_are_on_disk_once_built(abo: list[dict[str, Any]]) -> None:
    photos = PUBLIC / "catalogue" / "abo"
    if not any(photos.glob("*.webp")):
        pytest.skip("ABO photos are not committed; build them with `make abo-catalogue`")

    missing = [
        image[key]
        for item in abo
        for image in item["images"]
        for key in ("url", "thumb")
        if not (PUBLIC / image[key].lstrip("/")).is_file()
    ]
    assert not missing, f"{len(missing)} photos missing; run `make abo-catalogue`"


def test_abo_items_are_not_repeated(abo: list[dict[str, Any]]) -> None:
    items = [item["source"]["item_id"] for item in abo]
    photos = [item["images"][0]["url"] for item in abo]

    assert len(items) == len(set(items))
    assert len(photos) == len(set(photos))


def test_most_abo_products_have_several_different_photos(abo: list[dict[str, Any]]) -> None:
    photos = [[image["url"] for image in item["images"]] for item in abo]

    assert all(1 <= len(urls) <= 5 and len(urls) == len(set(urls)) for urls in photos)
    assert sum(len(urls) > 1 for urls in photos) >= 0.9 * len(photos)


def test_adverts_repeats_and_other_items_are_not_shown(abo: list[dict[str, Any]]) -> None:
    skips: dict[str, dict[str, str]] = json.loads(
        (CATALOGUE / "abo_photo_skips.json").read_text(encoding="utf-8")
    )
    shown = {
        item["source"]["item_id"]: {Path(image["url"]).stem for image in item["images"]}
        for item in abo
    }

    assert skips.keys() <= shown.keys(), "the skip list names an item the catalogue lacks"
    for item_id, photos in skips.items():
        assert not shown[item_id] & {Path(path).stem for path in photos}, item_id
        assert set(photos.values()) <= {"advert", "repeat", "other item", "hard to see"}


@pytest.mark.parametrize("festival", get_args(Festival))
def test_every_kind_on_a_festival_shelf_exists_in_the_catalogue(
    festival: Festival, records: tuple[list[Any], list[Any]]
) -> None:
    """A renamed category or a misspelt word would quietly leave a gap on the shelf (ADR 0038)."""
    _, products = records
    kinds = SHELVES[festival]
    assert len({kind.category for kind in kinds}) >= 5
    for kind in kinds:
        starts = "|".join(re.escape(word) for word in kind.words)
        found = [
            p.name_en
            for p in products
            if p.subcategory_slug == kind.category
            and re.search(rf"\b(?:{starts})", p.name_en, re.IGNORECASE)
        ]
        assert found, kind


# --- Sizes (ADR 0040) ----------------------------------------------------------------------------

WORN = {
    *("shoes", "boot", "sandal", "tshirt", "shirt", "jeans", "jacket", "kurta", "dress"),
    *("lehenga", "sweater", "trousers", "babywear"),
}
SKU_LENGTH = 60  # the column


@pytest.fixture(scope="module")
def size_groups() -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = json.loads((CATALOGUE / "sizes.json").read_text(encoding="utf-8"))
    return data


def test_everything_worn_has_sizes_and_nothing_else(records: tuple[list[Any], list[Any]]) -> None:
    """A new shoe without a size could be ordered, but nobody would know which one to pack."""
    _, products = records

    without = [p.ref for p in products if p.product_type in WORN and not p.sizes]
    unexpected = [p.ref for p in products if p.product_type not in WORN and p.sizes]

    assert (without, unexpected) == ([], [])


def test_every_product_in_the_sizes_file_exists_once(
    size_groups: list[dict[str, Any]], records: tuple[list[Any], list[Any]]
) -> None:
    _, products = records
    listed = [ref for group in size_groups for ref in group["products"]]

    assert len(listed) == len(set(listed))
    assert set(listed) <= {p.ref for p in products}


def test_shoes_say_which_system_their_size_is_in(records: tuple[list[Any], list[Any]]) -> None:
    _, products = records

    for p in products:
        if p.product_type in {"shoes", "boot", "sandal"}:
            assert all(re.fullmatch(r"EU \d\d", size) for size in p.sizes), p.ref
        assert len(p.sizes) == len(set(p.sizes))
        assert all(len(f"{p.sku}-{size}") <= SKU_LENGTH for size in p.sizes), p.ref


def test_childrens_clothes_are_sized_by_age(records: tuple[list[Any], list[Any]]) -> None:
    _, products = records
    clothes = [p for p in products if p.category_slug == "kids-fashion" and p.sizes]

    for p in clothes:
        if "footwear" not in p.subcategory_slug:
            assert all(re.fullmatch(r"\d+-\d+ (months|years)", s) for s in p.sizes), p.ref
            assert in_size_order(p.sizes) == list(p.sizes), p.ref


# --- What goes with what (ADR 0045) --------------------------------------------------------------


def test_what_goes_with_a_product_is_another_one_without_a_size(
    records: tuple[list[Any], list[Any]],
) -> None:
    _, products = records
    by_slug = {p.slug: p for p in products}
    groups = json.loads((CATALOGUE / "goes_with.json").read_text(encoding="utf-8"))
    listed = [slug for group in groups for slug in group["for"]]

    assert len(listed) == len(set(listed))
    assert set(listed) <= set(by_slug)
    for group in groups:
        for companion in group["with"]:
            assert companion in by_slug, companion
            assert not by_slug[companion].sizes, companion
            assert companion not in group["for"], companion
    assert by_slug["samsung-galaxy-a15-6gb-128gb"].goes_with[0] == "samsung-25w-usb-c-fast-charger"
