"""Loading the sample catalogue, and keeping a running shop up to date with it.

Used by scripts/import_catalogue.py: the full import (`make seed`) and the part that every deploy
runs (`--details`). What sellers do themselves goes through service.py.
"""

import random
import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.catalog import repository
from app.modules.catalog.models import Category, Offer, PriceHistory, Product, ProductVariant
from app.modules.users import service as users_service


@dataclass(frozen=True)
class SellerRecord:
    ref: str
    business_name: str
    pan_vat_number: str
    email: str
    verified: bool
    ships_from_district: str | None = None
    vat_registered: bool = False


@dataclass(frozen=True)
class OfferRecord:
    seller_ref: str
    price_paisa: int
    delivery_fee_paisa: int
    stock: int  # over all sizes
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int
    # (recorded_at, price_paisa), oldest first; the last entry must equal price_paisa.
    price_history: list[tuple[datetime, int]] = field(default_factory=list)


@dataclass(frozen=True)
class ProductRecord:
    ref: str
    sku: str
    slug: str
    name_en: str
    name_ne: str | None
    name_romanized: str
    brand: str | None
    category_slug: str
    category_name_en: str
    category_name_ne: str | None
    subcategory_slug: str
    subcategory_name_en: str
    mrp_paisa: int | None
    is_local_product: bool
    product_type: str
    images: list[dict[str, Any]]
    offers: list[OfferRecord]
    # Feature bullets, one per line; colour and material as listed by the source dataset.
    description: str | None = None
    colour: str | None = None
    material: str | None = None
    # Smallest first, as buyers read them ("EU 41", "M", "32"). Empty: it comes in one size.
    sizes: tuple[str, ...] = ()


@dataclass
class ImportResult:
    sellers_created: int = 0
    categories_created: int = 0
    products_created: int = 0
    products_updated: int = 0
    offers_created: int = 0
    price_rows_created: int = 0


# --- Sizes (ADR 0040) ----------------------------------------------------------------------------

ONE_SIZE_SOLD_OUT = 0.35  # the share of sample listings where one size has run out


def split_stock(total: int, sizes: int, key: str) -> list[int]:
    """Divide a sample listing's stock over its sizes. The middle ones get the most, and now and
    then one is sold out, as in a real shop. The same key always gives the same answer."""
    rng = random.Random(key)  # noqa: S311 - it divides sample stock, nothing secret
    middle = (sizes - 1) / 2
    weights = [(middle + 1 - abs(i - middle)) * rng.uniform(0.7, 1.3) for i in range(sizes)]
    if sizes > 1 and rng.random() < ONE_SIZE_SOLD_OUT:
        weights[rng.randrange(sizes)] = 0
    parts = [int(total * weight / sum(weights)) for weight in weights]
    heaviest = sorted(range(sizes), key=lambda i: -weights[i])
    for i in heaviest[: total - sum(parts)]:  # what rounding down left over
        parts[i] += 1
    return parts


def _sku(base: str, size: str) -> str:
    return f"{base}-{re.sub(r'[^A-Za-z0-9]', '', size).upper()}"


def _give_sizes(session: Session, product: Product, item: ProductRecord) -> bool:
    """Create the product's sizes, once. A product that was sold without them has its listings
    divided over the sizes. Returns whether anything changed."""
    if not item.sizes or any(v.attributes for v in product.variants):
        return False
    before = list(product.variants)
    sizes = [
        ProductVariant(
            product_id=product.id, sku=_sku(item.sku, size), attributes={"size": size}, position=n
        )
        for n, size in enumerate(item.sizes)
    ]
    for variant in sizes:
        repository.add(session, variant)
    for variant in before:
        for listing in list(variant.offers):
            _divide(session, listing, sizes, key=f"{item.ref}-{listing.seller_id}")
        _take_away(session, variant)
    session.expire(product, ["variants"])
    return True


def _divide(session: Session, listing: Offer, sizes: Sequence[ProductVariant], key: str) -> None:
    """One listing per size, on the same terms. Each takes the price history along, so the price
    graph, the lowest price and the deals stay what they were."""
    history = repository.price_history_of(session, listing.id)
    for variant, stock in zip(sizes, split_stock(listing.stock, len(sizes), key), strict=True):
        sized = Offer(
            variant_id=variant.id,
            seller_id=listing.seller_id,
            price_paisa=listing.price_paisa,
            delivery_fee_paisa=listing.delivery_fee_paisa,
            stock=stock,
            cod_available=listing.cod_available,
            delivery_days_min=listing.delivery_days_min,
            delivery_days_max=listing.delivery_days_max,
            is_active=listing.is_active,
        )
        repository.add(session, sized)
        for row in history:
            copy = PriceHistory(
                offer_id=sized.id, price_paisa=row.price_paisa, recorded_at=row.recorded_at
            )
            repository.add(session, copy)


def _take_away(session: Session, variant: ProductVariant) -> None:
    """Remove a variant and its listings. If an order, a cart or a sale points at one they stay,
    hidden and empty: nobody may end up with a size that they didn't choose."""
    try:
        with session.begin_nested():
            repository.delete_variant(session, variant.id)
    except IntegrityError:
        repository.empty_variant(session, variant.id)
    session.expire_all()


# --- A running shop ------------------------------------------------------------------------------


def _set_details(product: Product, item: ProductRecord) -> None:
    """The photos and texts of a catalogue product. A detail the files no longer have goes."""
    attributes: dict[str, Any] = {
        "is_local_product": item.is_local_product,
        "type": item.product_type,
    }
    if item.colour:
        attributes["colour"] = item.colour
    if item.material:
        attributes["material"] = item.material
    product.description = item.description
    product.attributes = attributes
    product.images = item.images


def refresh_details(session: Session, products: Sequence[ProductRecord]) -> int:
    """Bring the photos, texts and sizes of a running shop's catalogue products up to date with
    the catalogue files. Unlike an import it adds no products or sellers, and leaves names, prices
    and a listing's total stock as they are. Returns how many products changed."""
    updated = 0
    for item in products:
        product = repository.get_product_by_ref(session, item.ref)
        if product is not None:
            _set_details(product, item)
            changed = session.is_modified(product)
            sized = _give_sizes(session, product, item)
            updated += changed or sized
    session.commit()
    return updated


# --- The full import -----------------------------------------------------------------------------


def import_catalogue(
    session: Session,
    sellers: Sequence[SellerRecord],
    products: Sequence[ProductRecord],
    *,
    demo_password: str,
) -> ImportResult:
    """Create or update sellers, categories, products, variants and offers. Safe to re-run:
    rows are matched on stable keys (email, slug, external ref, SKU, variant+seller) and price
    history is written only for offers created in this run, so it is never duplicated."""
    result = ImportResult()
    seller_ids = {s.ref: _import_seller(session, s, demo_password, result) for s in sellers}
    categories: dict[str, Category] = {}
    for item in products:
        category = _import_category(session, item, categories, result)
        product = _import_product(session, item, category, result)
        _give_sizes(session, product, item)
        variants = _variants_for(session, product, item)
        for off in item.offers:
            key = f"{item.ref}-{off.seller_ref}"
            stocks = split_stock(off.stock, len(variants), key) if item.sizes else [off.stock]
            for variant, stock in zip(variants, stocks, strict=True):
                _import_offer(session, variant, seller_ids[off.seller_ref], off, stock, result)
    session.commit()
    return result


def _import_seller(
    session: Session, seller: SellerRecord, password: str, result: ImportResult
) -> uuid.UUID:
    user = users_service.find_by_email(session, seller.email)
    if user is None:
        user = users_service.create_user(
            session,
            email=seller.email,
            password=password,
            full_name=seller.business_name,
            role=users_service.UserRole.SELLER,
            seller=users_service.SellerDetails(
                seller.business_name, seller.pan_vat_number, seller.ships_from_district
            ),
        )
        result.sellers_created += 1
    users_service.set_ships_from(user, seller.ships_from_district)
    users_service.set_vat_registered(user, seller.vat_registered)
    if seller.verified:
        users_service.mark_seller_verified(user)
    return user.id


def _import_category(
    session: Session, item: ProductRecord, known: dict[str, Category], result: ImportResult
) -> Category:
    """The product's subcategory, created with its parent if they are new."""

    def find(slug: str, name_en: str, name_ne: str | None, parent: Category | None) -> Category:
        if slug not in known:
            category = repository.get_category_by_slug(session, slug)
            if category is None:
                category = Category(
                    slug=slug,
                    name_en=name_en,
                    name_ne=name_ne,
                    parent_id=parent.id if parent else None,
                    sort_order=len(known),
                )
                repository.add(session, category)
                result.categories_created += 1
            known[slug] = category
        return known[slug]

    top = find(item.category_slug, item.category_name_en, item.category_name_ne, None)
    return find(item.subcategory_slug, item.subcategory_name_en, None, top)


def _import_product(
    session: Session, item: ProductRecord, category: Category, result: ImportResult
) -> Product:
    product = repository.get_product_by_ref(session, item.ref)
    if product is None:
        product = Product(external_ref=item.ref, category_id=category.id, slug=item.slug)
        result.products_created += 1
    else:
        result.products_updated += 1
    product.category_id = category.id
    product.slug = item.slug
    product.name_en = item.name_en
    product.name_ne = item.name_ne
    product.name_romanized = item.name_romanized
    product.brand = item.brand
    product.mrp_paisa = item.mrp_paisa
    _set_details(product, item)
    repository.add(session, product)
    return product


def _variants_for(
    session: Session, product: Product, item: ProductRecord
) -> Sequence[ProductVariant]:
    """The variants the file's offers belong to: one per size, or the one without options."""
    if item.sizes:
        by_size = {v.attributes.get("size"): v for v in product.variants}
        return [by_size[size] for size in item.sizes]
    variant = repository.get_variant_by_sku(session, item.sku)
    if variant is None:
        variant = ProductVariant(product_id=product.id, sku=item.sku, attributes={})
        repository.add(session, variant)
    return [variant]


def _import_offer(
    session: Session,
    variant: ProductVariant,
    seller_id: uuid.UUID,
    off: OfferRecord,
    stock: int,
    result: ImportResult,
) -> None:
    offer = repository.get_offer(session, variant.id, seller_id)
    created = offer is None
    if offer is None:
        offer = Offer(variant_id=variant.id, seller_id=seller_id)
        result.offers_created += 1
    offer.price_paisa = off.price_paisa
    offer.delivery_fee_paisa = off.delivery_fee_paisa
    offer.stock = stock
    offer.cod_available = off.cod_available
    offer.delivery_days_min = off.delivery_days_min
    offer.delivery_days_max = off.delivery_days_max
    offer.is_active = True
    repository.add(session, offer)
    if created:
        for recorded_at, price in off.price_history:
            repository.add(
                session, PriceHistory(offer_id=offer.id, price_paisa=price, recorded_at=recorded_at)
            )
            result.price_rows_created += 1
