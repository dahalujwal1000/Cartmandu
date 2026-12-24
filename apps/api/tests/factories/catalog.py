"""Synthetic catalogue records for tests, built through the real import service."""

import itertools
import re
from datetime import UTC, datetime, timedelta

from app.modules.catalog.importing import OfferRecord, ProductRecord, SellerRecord

# Relative to the real clock: the API computes the 30-day window from "now".
NOW = datetime.now(UTC)
_counter = itertools.count(1)


def slugify(text: str) -> str:
    """Same rule as scripts/import_catalogue.py."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def seller(
    ref: str, *, verified: bool = True, ships_from: str | None = "Kathmandu"
) -> SellerRecord:
    n = next(_counter)
    return SellerRecord(
        ref=ref,
        business_name=f"Test Pasal {ref}",
        pan_vat_number=str(700000000 + n),
        email=f"{ref.lower()}-{n}.seller@example.com",
        verified=verified,
        ships_from_district=ships_from,
    )


def offer(
    seller_ref: str,
    price: int,
    *,
    fee: int = 0,
    stock: int = 5,
    cod: bool = True,
    history: list[tuple[int, int]] | None = None,
) -> OfferRecord:
    """`history` is [(days_ago, price_paisa)], oldest first; defaults to a flat price."""
    points = history or [(40, price)]
    return OfferRecord(
        seller_ref=seller_ref,
        price_paisa=price,
        delivery_fee_paisa=fee,
        stock=stock,
        cod_available=cod,
        delivery_days_min=2,
        delivery_days_max=3,
        price_history=[(NOW - timedelta(days=d), p) for d, p in points],
    )


def product(
    ref: str,
    *,
    offers: list[OfferRecord],
    category: str = "Men's Fashion",
    subcategory: str = "Footwear",
    name: str | None = None,
    local: bool = False,
    kind: str = "shoes",
    sizes: tuple[str, ...] = (),
    goes_with: tuple[str, ...] = (),
) -> ProductRecord:
    cat_slug = slugify(category)
    return ProductRecord(
        ref=ref,
        sku=f"SKU-{ref}",
        slug=f"product-{ref.lower()}",
        name_en=name or f"Test Product {ref}",
        name_ne="जुत्ता",
        name_romanized="juta shoes",
        brand="Testbrand",
        category_slug=cat_slug,
        category_name_en=category,
        category_name_ne=None,
        subcategory_slug=f"{cat_slug}-{slugify(subcategory)}",
        subcategory_name_en=subcategory,
        mrp_paisa=None,
        is_local_product=local,
        product_type=kind,
        images=[],
        offers=offers,
        sizes=sizes,
        goes_with=goes_with,
    )
