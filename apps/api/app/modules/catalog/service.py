"""Catalogue business rules: browsing, product pages, price history and the catalogue import.

Other modules use this service, never the catalogue repository or models.
"""

import base64
import binascii
import uuid
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.catalog import repository
from app.modules.catalog.models import Category, Offer, PriceHistory, Product, ProductVariant
from app.modules.catalog.schemas import (
    CategoryRef,
    CategoryResponse,
    ImageResponse,
    OfferResponse,
    PricePoint,
    ProductDetail,
    ProductPage,
    ProductSort,
    ProductSummary,
    SuggestProduct,
    SuggestResponse,
    VariantResponse,
)
from app.modules.search import service as search_service
from app.modules.users import service as users_service

KATHMANDU = ZoneInfo("Asia/Kathmandu")
PRICE_HISTORY_DAYS = 30
MAX_PAGE_SIZE = 60


class CategoryNotFoundError(NotFoundError):
    code = "category_not_found"
    title = "Category not found"


class ProductNotFoundError(NotFoundError):
    code = "product_not_found"
    title = "Product not found"


class StockUnavailableError(ConflictError):
    code = "insufficient_stock"
    title = "Not enough stock for one of the items"


class InvalidCursorError(DomainError):
    status_code = 400
    code = "invalid_cursor"
    title = "The page cursor is not valid. Start again from the first page."


# --- Browsing --------------------------------------------------------------------------------


def category_tree(session: Session) -> list[CategoryResponse]:
    categories = repository.list_categories(session)
    children: dict[uuid.UUID, list[CategoryResponse]] = defaultdict(list)
    for cat in categories:
        if cat.parent_id is not None:
            children[cat.parent_id].append(CategoryResponse.model_validate(cat))
    return [
        CategoryResponse.model_validate(cat).model_copy(update={"children": children[cat.id]})
        for cat in categories
        if cat.parent_id is None
    ]


def encode_cursor(offset: int, *, any_match: bool = False) -> str:
    """`any_match` remembers that page 1 fell back to any-word matching, so later pages do too."""
    prefix = "a" if any_match else "o"
    return base64.urlsafe_b64encode(f"{prefix}:{offset}".encode()).decode()


def _any_cursor(cursor: str | None) -> bool:
    return cursor is not None and base64.urlsafe_b64decode(cursor.encode()).startswith(b"a:")


def decode_cursor(cursor: str | None) -> int:
    """Cursors are opaque to clients. Offset-based: fine for a catalogue of a few hundred rows."""
    if cursor is None:
        return 0
    try:
        prefix, _, value = base64.urlsafe_b64decode(cursor.encode()).decode().partition(":")
        offset = int(value)
    except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
        raise InvalidCursorError() from exc
    if prefix not in ("o", "a") or offset < 0:
        raise InvalidCursorError()
    return offset


def list_products(
    session: Session,
    *,
    q: str | None = None,
    category: str | None = None,
    min_price: int | None = None,
    max_price: int | None = None,
    sort: ProductSort = ProductSort.RELEVANCE,
    cursor: str | None = None,
    limit: int = 24,
) -> ProductPage:
    query = search_service.parse_query(q)
    if query.is_empty and sort is ProductSort.RELEVANCE:
        sort = ProductSort.NEWEST
    category_ids: list[uuid.UUID] | None = None
    if category is not None:
        cat = repository.get_category_by_slug(session, category)
        if cat is None:
            raise CategoryNotFoundError()
        category_ids = [cat.id, *repository.child_category_ids(session, cat.id)]

    offset = decode_cursor(cursor)
    limit = max(1, min(limit, MAX_PAGE_SIZE))

    def fetch(match_all: bool) -> list[repository.ProductRow]:
        return repository.list_products(
            session,
            search=query.expansions,
            match_all=match_all,
            category_ids=category_ids,
            min_price=min_price,
            max_price=max_price,
            sort=sort,
            offset=offset,
            limit=limit + 1,  # one extra row tells us whether another page exists
        )

    match: Literal["all", "any", "none"] = "none"
    if not query.is_empty:
        # A cursor from a fallback page keeps later pages on any-word matching.
        match = "any" if _any_cursor(cursor) else "all"
    rows = fetch(match_all=match != "any")
    if match == "all" and not rows and offset == 0 and len(query.tokens) > 1:
        # Nothing matched every word: show products matching some of them, and say so.
        rows, match = fetch(match_all=False), "any"
    items = [
        ProductSummary(
            id=row.product.id,
            slug=row.product.slug,
            name_en=row.product.name_en,
            name_ne=row.product.name_ne,
            brand=row.product.brand,
            category=CategoryRef.model_validate(row.product.category),
            best_price_paisa=row.best_price_paisa,
            mrp_paisa=row.product.mrp_paisa,
            offer_count=row.offer_count,
            in_stock=row.total_stock > 0,
            cod_available=row.cod_available,
            image=_first_image(row.product.images),
        )
        for row in rows[:limit]
    ]
    next_cursor = (
        encode_cursor(offset + limit, any_match=match == "any") if len(rows) > limit else None
    )
    return ProductPage(items=items, next_cursor=next_cursor, match=match)


def suggest(session: Session, q: str, *, limit: int = 6) -> SuggestResponse:
    """Autosuggest: up to 3 matching categories and `limit` best-matching products."""
    query = search_service.parse_query(q)
    if query.is_empty:
        return SuggestResponse(query="", categories=[], products=[])

    terms = {term for terms in query.expansions for term in terms}
    categories = [
        CategoryRef.model_validate(cat)
        for cat in repository.list_categories(session)
        if any(
            term in cat.name_en.lower() or (cat.name_ne and term in cat.name_ne) for term in terms
        )
    ][:3]
    page = list_products(session, q=q, sort=ProductSort.RELEVANCE, limit=limit)
    products = [
        SuggestProduct(
            slug=item.slug,
            name_en=item.name_en,
            category=item.category,
            best_price_paisa=item.best_price_paisa,
            image=item.image,
        )
        for item in page.items
    ]
    return SuggestResponse(query=query.text, categories=categories, products=products)


def get_product(session: Session, slug: str, *, now: datetime | None = None) -> ProductDetail:
    product = repository.get_product_by_slug(session, slug)
    if product is None:
        raise ProductNotFoundError()
    now = now or datetime.now(UTC)

    active = [o for v in product.variants for o in v.offers if o.is_active]
    sellers = users_service.get_seller_summaries(session, list({o.seller_id for o in active}))

    def offer_response(offer: Offer) -> OfferResponse:
        seller = sellers.get(offer.seller_id)
        return OfferResponse(
            id=offer.id,
            seller_id=offer.seller_id,
            seller_name=seller.business_name if seller else "Unknown seller",
            seller_verified=seller.verified if seller else False,
            price_paisa=offer.price_paisa,
            delivery_fee_paisa=offer.delivery_fee_paisa,
            landed_price_paisa=offer.landed_price_paisa,
            stock=offer.stock,
            cod_available=offer.cod_available,
            delivery_days_min=offer.delivery_days_min,
            delivery_days_max=offer.delivery_days_max,
        )

    variants = [
        VariantResponse(
            id=v.id,
            sku=v.sku,
            attributes={str(k): str(val) for k, val in v.attributes.items()},
            offers=[
                offer_response(o)
                for o in sorted(
                    (o for o in v.offers if o.is_active),
                    key=lambda o: (o.landed_price_paisa, o.price_paisa, str(o.id)),
                )
            ],
        )
        for v in product.variants
    ]

    window_start = _day_start(_local_day(now) - timedelta(days=PRICE_HISTORY_DAYS - 1))
    history = repository.price_history_since(session, [o.id for o in active], window_start)
    points = daily_lowest_prices(history, today=_local_day(now))
    current = min((o.price_paisa for o in active), default=None)

    parent = product.category.parent
    return ProductDetail(
        id=product.id,
        slug=product.slug,
        name_en=product.name_en,
        name_ne=product.name_ne,
        brand=product.brand,
        description=product.description,
        category=CategoryRef.model_validate(product.category),
        parent_category=CategoryRef.model_validate(parent) if parent else None,
        mrp_paisa=product.mrp_paisa,
        best_price_paisa=min((o.landed_price_paisa for o in active), default=None),
        is_local_product=bool(product.attributes.get("is_local_product", False)),
        colour=product.attributes.get("colour"),
        material=product.attributes.get("material"),
        images=[ImageResponse(**img) for img in product.images],
        variants=variants,
        price_history=points,
        lowest_in_30_days=is_lowest_in_window(current, points),
    )


@dataclass(frozen=True)
class OfferInfo:
    """What the cart and checkout need to know about one offer and its product."""

    offer_id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    image: ImageResponse | None
    variant_attributes: dict[str, str]
    seller_id: uuid.UUID
    price_paisa: int
    delivery_fee_paisa: int
    stock: int
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int
    purchasable: bool  # offer active and product not withdrawn


def get_offer_infos(session: Session, offer_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, OfferInfo]:
    infos: dict[uuid.UUID, OfferInfo] = {}
    for offer in repository.get_offers_with_products(session, list(set(offer_ids))):
        product = offer.variant.product
        infos[offer.id] = OfferInfo(
            offer_id=offer.id,
            product_slug=product.slug,
            name_en=product.name_en,
            name_ne=product.name_ne,
            image=_first_image(product.images),
            variant_attributes={str(k): str(v) for k, v in offer.variant.attributes.items()},
            seller_id=offer.seller_id,
            price_paisa=offer.price_paisa,
            delivery_fee_paisa=offer.delivery_fee_paisa,
            stock=offer.stock,
            cod_available=offer.cod_available,
            delivery_days_min=offer.delivery_days_min,
            delivery_days_max=offer.delivery_days_max,
            purchasable=offer.is_active and product.deleted_at is None,
        )
    return infos


def _first_image(images: list[dict[str, Any]]) -> ImageResponse | None:
    return ImageResponse(**images[0]) if images else None


# --- Price history (pure functions, unit tested) ---------------------------------------------


def _local_day(moment: datetime) -> date:
    return moment.astimezone(KATHMANDU).date()


def _day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=KATHMANDU)


def daily_lowest_prices(
    history: Iterable[PriceHistory], *, today: date, days: int = PRICE_HISTORY_DAYS
) -> list[PricePoint]:
    """One point per Kathmandu calendar day: the lowest offer price in force at the end of
    that day. Days before any offer had a price are left out."""
    by_offer: dict[uuid.UUID, list[PriceHistory]] = defaultdict(list)
    for row in sorted(history, key=lambda r: r.recorded_at):
        by_offer[row.offer_id].append(row)

    points: list[PricePoint] = []
    for i in range(days - 1, -1, -1):
        day = today - timedelta(days=i)
        day_end = _day_start(day + timedelta(days=1))
        prices = [
            in_force[-1].price_paisa
            for rows in by_offer.values()
            if (in_force := [r for r in rows if r.recorded_at < day_end])
        ]
        if prices:
            points.append(PricePoint(day=day, price_paisa=min(prices)))
    return points


def is_lowest_in_window(current_price: int | None, points: Sequence[PricePoint]) -> bool:
    """True only when today's price is the window's lowest AND the price was higher at some
    point in the window. A price that never changed does not earn the badge."""
    if current_price is None or not points:
        return False
    prices = [p.price_paisa for p in points]
    return current_price <= min(prices) and max(prices) > current_price


# --- Catalogue import (used by scripts/import_catalogue.py) ----------------------------------


@dataclass(frozen=True)
class SellerRecord:
    ref: str
    business_name: str
    pan_vat_number: str
    email: str
    verified: bool
    ships_from_district: str | None = None


@dataclass(frozen=True)
class OfferRecord:
    seller_ref: str
    price_paisa: int
    delivery_fee_paisa: int
    stock: int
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


@dataclass
class ImportResult:
    sellers_created: int = 0
    categories_created: int = 0
    products_created: int = 0
    products_updated: int = 0
    offers_created: int = 0
    price_rows_created: int = 0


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

    seller_ids: dict[str, uuid.UUID] = {}
    for seller in sellers:
        user = users_service.find_by_email(session, seller.email)
        if user is None:
            user = users_service.create_user(
                session,
                email=seller.email,
                password=demo_password,
                full_name=seller.business_name,
                role=users_service.UserRole.SELLER,
                seller=users_service.SellerDetails(
                    seller.business_name, seller.pan_vat_number, seller.ships_from_district
                ),
            )
            result.sellers_created += 1
        users_service.set_ships_from(user, seller.ships_from_district)
        if seller.verified:
            users_service.mark_seller_verified(user)
        seller_ids[seller.ref] = user.id

    categories: dict[str, Category] = {}

    def category(slug: str, name_en: str, name_ne: str | None, parent: Category | None) -> Category:
        if slug in categories:
            return categories[slug]
        cat = repository.get_category_by_slug(session, slug)
        if cat is None:
            cat = Category(
                slug=slug,
                name_en=name_en,
                name_ne=name_ne,
                parent_id=parent.id if parent else None,
                sort_order=len(categories),
            )
            repository.add(session, cat)
            result.categories_created += 1
        categories[slug] = cat
        return cat

    for item in products:
        top = category(item.category_slug, item.category_name_en, item.category_name_ne, None)
        sub = category(item.subcategory_slug, item.subcategory_name_en, None, top)

        product = repository.get_product_by_ref(session, item.ref)
        if product is None:
            product = Product(external_ref=item.ref, category_id=sub.id, slug=item.slug, name_en="")
            result.products_created += 1
        else:
            result.products_updated += 1
        product.category_id = sub.id
        product.slug = item.slug
        product.name_en = item.name_en
        product.name_ne = item.name_ne
        product.name_romanized = item.name_romanized
        product.brand = item.brand
        product.mrp_paisa = item.mrp_paisa
        product.description = item.description
        attributes: dict[str, Any] = {
            "is_local_product": item.is_local_product,
            "type": item.product_type,
        }
        if item.colour:
            attributes["colour"] = item.colour
        if item.material:
            attributes["material"] = item.material
        product.attributes = attributes
        product.images = item.images
        repository.add(session, product)

        variant = repository.get_variant_by_sku(session, item.sku)
        if variant is None:
            variant = ProductVariant(product_id=product.id, sku=item.sku, attributes={})
            repository.add(session, variant)

        for off in item.offers:
            seller_id = seller_ids[off.seller_ref]
            offer = repository.get_offer(session, variant.id, seller_id)
            created = offer is None
            if offer is None:
                offer = Offer(variant_id=variant.id, seller_id=seller_id, price_paisa=1)
                result.offers_created += 1
            offer.price_paisa = off.price_paisa
            offer.delivery_fee_paisa = off.delivery_fee_paisa
            offer.stock = off.stock
            offer.cod_available = off.cod_available
            offer.delivery_days_min = off.delivery_days_min
            offer.delivery_days_max = off.delivery_days_max
            offer.is_active = True
            repository.add(session, offer)
            if created:
                for recorded_at, price in off.price_history:
                    repository.add(
                        session,
                        PriceHistory(offer_id=offer.id, price_paisa=price, recorded_at=recorded_at),
                    )
                    result.price_rows_created += 1

    session.commit()
    return result


def reserve_stock(session: Session, quantities: Mapping[uuid.UUID, int]) -> None:
    """Take stock for an order. All or nothing: raises if any offer is short or withdrawn."""
    offers = {o.id: o for o in repository.lock_offers(session, list(quantities))}
    for offer_id, quantity in quantities.items():
        offer = offers.get(offer_id)
        if offer is None or not offer.is_active or offer.stock < quantity:
            raise StockUnavailableError()
    for offer_id, quantity in quantities.items():
        offers[offer_id].stock -= quantity
    session.flush()


def release_stock(session: Session, quantities: Mapping[uuid.UUID, int]) -> None:
    """Put stock back when an order is cancelled or refunded before delivery."""
    offers = {o.id: o for o in repository.lock_offers(session, list(quantities))}
    for offer_id, quantity in quantities.items():
        if offer_id in offers:
            offers[offer_id].stock += quantity
    session.flush()
