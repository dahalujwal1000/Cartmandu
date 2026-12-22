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

    assert len(products) >= 600  # 195 hand-written plus about 500 from ABO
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
        image = record.images[0]
        assert image["source"] == "abo" and image["credit_name"] == "Amazon.com"
        assert image["url"].startswith("/catalogue/abo/") and image["thumb"].endswith("-480.webp")
        # No seller asks more than the printed MRP.
        assert record.mrp_paisa is not None
        assert all(o.price_paisa <= record.mrp_paisa for o in record.offers), record.ref


def test_abo_photos_are_on_disk_once_built(abo: list[dict[str, Any]]) -> None:
    photos = PUBLIC / "catalogue" / "abo"
    if not any(photos.glob("*.webp")):
        pytest.skip("ABO photos are not committed; build them with `make abo-catalogue`")

    for item in abo:
        for key in ("url", "thumb"):
            path = item["images"][0][key]
            assert (PUBLIC / path.lstrip("/")).is_file(), path


def test_abo_items_are_not_repeated(abo: list[dict[str, Any]]) -> None:
    items = [item["source"]["item_id"] for item in abo]
    photos = [item["images"][0]["url"] for item in abo]

    assert len(items) == len(set(items))
    assert len(photos) == len(set(photos))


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
