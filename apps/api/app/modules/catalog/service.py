"""Catalogue business rules: browsing, product pages, price history, listings, deals and sales.
The catalogue import is in importing.py.

Other modules use this service, never the catalogue repository or models.
"""

import base64
import binascii
import re
import secrets
import uuid
from collections import defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal, cast
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, NotFoundError, PermissionDeniedError
from app.modules.catalog import fit, repository, season, seller_repository
from app.modules.catalog.listing_check import ToAdd, to_add
from app.modules.catalog.models import (
    Category,
    Offer,
    PriceHistory,
    Product,
    ProductVariant,
    SaleEvent,
    SaleOffer,
)
from app.modules.catalog.schemas import (
    AdminCategory,
    AdminSaleOut,
    BrandCount,
    CategoryIn,
    CategoryPage,
    CategoryRef,
    CategoryResponse,
    CategoryUpdate,
    CurrentSaleOut,
    DealItem,
    DealPage,
    ImageResponse,
    OfferResponse,
    OfferSale,
    PricePoint,
    ProductDetail,
    ProductPage,
    ProductSort,
    ProductSummary,
    SaleEventIn,
    SaleEventOut,
    SaleItem,
    SaleOfferIn,
    SalePageOut,
    SaleStatus,
    SaleTheme,
    SaleThemeIn,
    SellerRecord,
    SellerSaleOffer,
    SellerSaleOut,
    SizeGroup,
    SuggestProduct,
    SuggestResponse,
    VariantResponse,
)
from app.modules.catalog.search_match import SearchMatch, starts_a_word
from app.modules.catalog.searching import Reading, first_that_finds, readings, same_reading
from app.modules.catalog.sizes import (
    MAX_SIZES,
    ages_of,
    by_kind,
    carry_price_history,
    clean_size,
    put_in_order,
    sized_sku,
    take_away,
)
from app.modules.search import service as search_service
from app.modules.search.departments import department_of
from app.modules.users import service as users_service

Kind = repository.Kind
KindRow = repository.KindRow
KATHMANDU = ZoneInfo("Asia/Kathmandu")
PRICE_HISTORY_DAYS = 30
# The "Lowest price in 30 days" badge: at least this much less than on this many of those days.
LOWEST_MIN_DROP_PERCENT = 5
LOWEST_MIN_DEARER_DAYS = 7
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


def _shelf_counts(session: Session) -> dict[uuid.UUID, int]:
    """How many products the list of each category shows (`_category_ids`)."""
    counts: dict[uuid.UUID, int] = defaultdict(int)
    for category_id, parent_id, products in repository.listed_product_counts(session):
        counts[category_id] += products
        if parent_id is not None:
            counts[parent_id] += products
    return counts


def _categories(session: Session) -> tuple[list[CategoryResponse], dict[str, CategoryResponse]]:
    """The main categories with their subcategories, and every one of them by its slug."""
    counts = _shelf_counts(session)
    rows = repository.visible_categories(session)
    out = {
        cat.id: CategoryResponse.model_validate(cat).model_copy(
            update={"product_count": counts.get(cat.id, 0), "children": []}
        )
        for cat in rows
    }
    for cat in rows:
        if cat.parent_id is not None:
            out[cat.parent_id].children.append(out[cat.id])
    main = [out[cat.id] for cat in rows if cat.parent_id is None]
    return main, {category.slug: category for category in out.values()}


def category_tree(session: Session) -> list[CategoryResponse]:
    return _categories(session)[0]


_CURSOR_MATCH: dict[str, SearchMatch] = {"o": "all", "a": "any", "s": "similar"}
_CORRECTED = "c"


def encode_cursor(offset: int, *, match: SearchMatch = "all", corrected: bool = False) -> str:
    """`match` and `corrected` remember how page 1 read the search, so later pages do the same."""
    prefix = next(p for p, m in _CURSOR_MATCH.items() if m == match)
    text = f"{prefix}{_CORRECTED if corrected else ''}:{offset}"
    return base64.urlsafe_b64encode(text.encode()).decode()


def _cursor_reading(cursor: str) -> tuple[SearchMatch, bool]:
    """How the page behind this (already decoded, so valid) cursor was read."""
    prefix = base64.urlsafe_b64decode(cursor.encode()).decode().partition(":")[0]
    return _CURSOR_MATCH[prefix[0]], prefix[1:] == _CORRECTED


def decode_cursor(cursor: str | None) -> int:
    """Cursors are opaque to clients. Offset-based: fine for a catalogue of a few hundred rows."""
    if cursor is None:
        return 0
    try:
        prefix, _, value = base64.urlsafe_b64decode(cursor.encode()).decode().partition(":")
        offset = int(value)
    except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
        raise InvalidCursorError() from exc
    if prefix.removesuffix(_CORRECTED) not in _CURSOR_MATCH or offset < 0:
        raise InvalidCursorError()
    return offset


def list_products(
    session: Session,
    *,
    q: str | None = None,
    as_typed: bool = False,
    category: str | None = None,
    min_price: int | None = None,
    max_price: int | None = None,
    min_rating: int | None = None,
    brands: Sequence[str] = (),
    sizes: Sequence[str] = (),
    min_discount: int | None = None,
    seller_id: uuid.UUID | None = None,
    seller: str | None = None,
    sort: ProductSort = ProductSort.RELEVANCE,
    cursor: str | None = None,
    limit: int = 24,
    include_facets: bool = True,
    typing: bool = False,
) -> ProductPage:
    if seller is not None:
        shop = users_service.seller_by_slug(session, seller)
        if shop is None:
            raise ShopNotFoundError()
        seller_id = shop.user_id
    synonyms = search_service.admin_synonyms(session)
    typed = search_service.parse_query(q, synonyms)
    if typed.is_empty and sort is ProductSort.RELEVANCE:
        sort = ProductSort.NEWEST
    offset = decode_cursor(cursor)
    limit = max(1, min(limit, MAX_PAGE_SIZE))
    now = datetime.now(UTC)
    wanted = repository.ProductFilters(
        typing=typing,
        category_ids=_category_ids(session, category) if category is not None else None,
        min_price=min_price,
        max_price=max_price,
        min_rating=min_rating,
        brands=tuple(b.strip() for b in brands if b.strip()),
        sizes=tuple(s.strip() for s in sizes if s.strip()),
        min_discount=min_discount,
        seller_id=seller_id,
    )

    def fetch(reading: Reading) -> list[repository.ProductRow]:
        return repository.list_products(
            session,
            _worded(wanted, reading),
            sort=sort,
            offset=offset,
            limit=limit + 1,  # one extra row tells us whether another page exists
            at=now,
        )

    if cursor is None:
        ways = readings(session, typed, synonyms, typing=typing, as_typed=as_typed)
    else:
        ways = iter([same_reading(session, typed, synonyms, *_cursor_reading(cursor))])
    reading, rows = first_that_finds(ways, fetch) or (Reading(typed), [])
    after = encode_cursor(offset + limit, match=reading.match, corrected=reading.corrected)
    page = ProductPage(
        items=[_summary(row) for row in rows[:limit]],
        next_cursor=after if len(rows) > limit else None,
        match="none" if typed.is_empty else reading.match,
        corrected=reading.query.text if reading.corrected else None,
    )
    if include_facets and offset == 0:
        _add_facets(session, page, _worded(wanted, reading), now)
    return page


def has_what_was_typed(page: ProductPage) -> bool:
    """Not only products that look alike, or that fit a corrected spelling."""
    return bool(page.items) and page.match != "similar" and page.corrected is None


def _worded(wanted: repository.ProductFilters, reading: Reading) -> repository.ProductFilters:
    query = reading.query
    return replace(wanted, search=query.expansions, match=reading.match, not_meant=query.not_meant)


def _add_facets(
    session: Session, page: ProductPage, filters: repository.ProductFilters, now: datetime
) -> None:
    """What the results can be narrowed to."""
    page.brands = [
        BrandCount(brand=b, count=n)
        for b, n in repository.brand_counts(session, filters, limit=20, at=now)
    ]
    in_stock = list(repository.sizes_in_stock(session, filters, at=now))
    page.sizes = [SizeGroup(kind=kind, sizes=found) for kind, found in by_kind(in_stock)]
    page.ages = ages_of(in_stock)
    page.categories = repository.categories_with_results(session, filters, at=now)


def _summary(row: repository.ProductRow) -> ProductSummary:
    return ProductSummary(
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
        rating_average=rating_average(row.product.rating_count, row.product.rating_sum),
        rating_count=row.product.rating_count,
        is_local_product=bool(row.product.attributes.get("is_local_product", False)),
        in_season=season.in_season(row.product.attributes.get("type"), season.month_now()),
    )


def rating_average(count: int, total: int) -> float | None:
    return round(total / count, 1) if count else None


def set_rating(
    session: Session, product_id: uuid.UUID, *, count: int, total: int, fits: dict[str, int]
) -> None:
    """Called by the reviews module whenever published reviews change. Does not commit."""
    repository.set_rating(session, product_id, count=count, total=total, fits=fits)


def product_names(
    session: Session, product_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, tuple[str, str]]:
    """(slug, English name) per product id, deleted products included (for admin screens)."""
    return repository.product_names(session, product_ids)


def summaries_by_slugs(session: Session, slugs: Sequence[str]) -> dict[str, ProductSummary]:
    """Product cards for the live products among `slugs` (deleted or unknown ones are left out)."""
    rows = repository.products_by_slugs(session, slugs, datetime.now(UTC))
    return {row.product.slug: _summary(row) for row in rows}


def summaries_by_ids(
    session: Session, product_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, ProductSummary]:
    """Product cards for the live products among `product_ids` (wishlist, M6)."""
    rows = repository.products_by_ids(session, product_ids, datetime.now(UTC))
    return {row.product.id: _summary(row) for row in rows}


def best_of_kinds(
    session: Session, kinds: Sequence[Kind], *, per_kind: int
) -> list[list[repository.KindRow]]:
    """For each kind, in the order asked: its best-rated products that can be bought now, with
    the offer whose price the card shows (the festival shelf, ADR 0038)."""
    found: list[list[repository.KindRow]] = [[] for _ in kinds]
    for row in repository.best_of_kinds(session, kinds, per_kind=per_kind, at=datetime.now(UTC)):
        found[row.kind].append(row)
    return found


@dataclass(frozen=True)
class PriceWatch:
    """What the wishlist alert job compares (M6)."""

    product_id: uuid.UUID
    slug: str
    name: str
    best_landed_paisa: int | None
    in_stock: bool
    landed_week_ago_paisa: int | None  # lowest landed price 7 days ago; None if no history


def price_watch(
    session: Session, product_ids: Sequence[uuid.UUID], *, now: datetime
) -> dict[uuid.UUID, PriceWatch]:
    """Live products only: a deleted product is missing from the result."""
    rows = repository.products_by_ids(session, product_ids, now)
    week_ago = repository.lowest_landed_at(session, product_ids, now - timedelta(days=7))
    return {
        row.product.id: PriceWatch(
            product_id=row.product.id,
            slug=row.product.slug,
            name=row.product.name_en,
            best_landed_paisa=row.best_price_paisa,
            in_stock=row.total_stock > 0,
            landed_week_ago_paisa=week_ago.get(row.product.id),
        )
        for row in rows
    }


def suggest(session: Session, q: str, *, limit: int = 6) -> SuggestResponse:
    """Autosuggest: up to 3 matching categories and `limit` best-matching products."""
    synonyms = search_service.admin_synonyms(session)
    typed = search_service.parse_query(q, synonyms)
    if typed.is_empty:
        return SuggestResponse(query="", categories=[], products=[])

    # Typeahead never renders brand counts. Avoid a second full search on each keystroke.
    page = list_products(session, q=q, limit=limit, include_facets=False, typing=True)
    meant = search_service.parse_query(page.corrected, synonyms) if page.corrected else typed
    terms = {term for terms in meant.expansions for term in terms}
    homes = {part.home for word in meant.tokens if (part := department_of(word))}
    fitting = [
        cat
        for cat in repository.visible_categories(session)
        if cat.slug in homes
        or any(starts_a_word(term, f"{cat.name_en} {cat.name_ne or ''}") for term in terms)
    ]
    fitting.sort(key=lambda cat: cat.slug not in homes)
    categories = [CategoryRef.model_validate(cat) for cat in fitting[:3]]
    products = [
        SuggestProduct(
            slug=item.slug,
            name_en=item.name_en,
            name_ne=item.name_ne,
            category=item.category,
            best_price_paisa=item.best_price_paisa,
            image=item.image,
        )
        for item in page.items
    ]
    return SuggestResponse(query=typed.text, categories=categories, products=products)


@dataclass(frozen=True)
class ProductRef:
    """What other modules need to attach something to a product (reviews)."""

    id: uuid.UUID
    slug: str
    offer_ids: tuple[uuid.UUID, ...]  # every offer, on sale or not
    name: str = ""
    seller_ids: tuple[uuid.UUID, ...] = ()  # sellers with an offer on sale (questions, M7)


def product_ref(session: Session, slug: str) -> ProductRef:
    product = repository.get_product_by_slug(session, slug)
    if product is None:
        raise ProductNotFoundError()
    offers = [o for v in product.variants for o in v.offers]
    return ProductRef(
        id=product.id,
        slug=product.slug,
        offer_ids=tuple(o.id for o in offers),
        name=product.name_en,
        seller_ids=tuple(dict.fromkeys(o.seller_id for o in offers if o.is_active)),
    )


def sitemap(session: Session) -> tuple[list[tuple[str, datetime]], list[str]]:
    """(product slug, last change) for products on sale, and every category slug (M9)."""
    categories = [c.slug for c in repository.visible_categories(session)]
    return repository.sitemap_products(session), categories


def product_ids_sold_by(session: Session, seller_id: uuid.UUID) -> list[uuid.UUID]:
    """Live products the seller has an offer on sale for (their questions tab, M7)."""
    return seller_repository.product_ids_sold_by(session, seller_id)


def _options(variant: ProductVariant) -> dict[str, str]:
    """What sets this variant apart, such as {"size": "EU 41"}."""
    return {str(k): str(v) for k, v in variant.attributes.items()}


def choices(product: Product) -> list[ProductVariant]:
    """The variants a buyer can choose from. A product that got its sizes later may still have the
    old variant without one: it stays for the orders and carts that point at it (ADR 0040)."""
    return [v for v in product.variants if v.attributes] or list(product.variants)


# Who knows how a seller's orders went sits above the catalogue, so the caller hands it in.
SellerRecords = Callable[[Session, list[uuid.UUID]], Mapping[uuid.UUID, SellerRecord]]


def get_product(
    session: Session,
    slug: str,
    *,
    now: datetime | None = None,
    seller_records: SellerRecords | None = None,
) -> ProductDetail:
    product = repository.get_product_by_slug(session, slug)
    if product is None:
        raise ProductNotFoundError()
    now = now or datetime.now(UTC)

    active = [o for v in product.variants for o in v.offers if o.is_active]
    seller_ids = list({o.seller_id for o in active})
    sellers = users_service.get_seller_summaries(session, seller_ids)
    records = seller_records(session, seller_ids) if seller_records else {}
    sales = _sale_prices(session, {o.id: o.price_paisa for o in active}, now)

    def item_price(offer: Offer) -> int:
        return sales[offer.id].price_paisa if offer.id in sales else offer.price_paisa

    def landed(offer: Offer) -> int:
        return item_price(offer) + offer.delivery_fee_paisa

    def offer_response(offer: Offer) -> OfferResponse:
        seller = sellers.get(offer.seller_id)
        sale = sales.get(offer.id)
        return OfferResponse(
            id=offer.id,
            seller_id=offer.seller_id,
            seller_name=seller.business_name if seller else "Unknown seller",
            seller_verified=seller.verified if seller else False,
            seller_slug=seller.slug if seller else "",
            seller_record=records.get(offer.seller_id),
            price_paisa=offer.price_paisa,
            delivery_fee_paisa=offer.delivery_fee_paisa,
            landed_price_paisa=offer.landed_price_paisa,
            stock=offer.stock,
            cod_available=offer.cod_available,
            delivery_days_min=offer.delivery_days_min,
            delivery_days_max=offer.delivery_days_max,
            sale_price_paisa=sale.price_paisa if sale else None,
            sale=(
                OfferSale(
                    slug=sale.event_slug,
                    name_en=sale.event_name_en,
                    name_ne=sale.event_name_ne,
                    ends_at=sale.ends_at,
                    units_left=sale.units_left,
                )
                if sale
                else None
            ),
        )

    variants = [
        VariantResponse(
            id=v.id,
            sku=v.sku,
            attributes=_options(v),
            offers=[
                offer_response(o)
                for o in sorted(
                    (o for o in v.offers if o.is_active),
                    key=lambda o: (landed(o), item_price(o), str(o.id)),
                )
            ],
        )
        for v in choices(product)
    ]

    window_start = _day_start(_local_day(now) - timedelta(days=PRICE_HISTORY_DAYS - 1))
    history = repository.price_history_since(session, [o.id for o in active], window_start)
    points = daily_lowest_prices(history, today=_local_day(now))
    buyable = [o for o in active if o.stock > 0] or active  # as on the cards (_offer_stats)
    current = min((o.price_paisa for o in buyable), default=None)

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
        best_price_paisa=min(map(landed, buyable), default=None),
        is_local_product=bool(product.attributes.get("is_local_product", False)),
        colour=product.attributes.get("colour"),
        material=product.attributes.get("material"),
        images=[ImageResponse(**img) for img in product.images],
        variants=variants,
        price_history=with_todays_price(points, min(map(item_price, buyable), default=None)),
        lowest_in_30_days=is_lowest_in_window(current, points),
        rating_average=rating_average(product.rating_count, product.rating_sum),
        rating_count=product.rating_count,
        fit=fit.summary(product.fit_counts),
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
    sale: "SalePrice | None" = None  # a running festival sale with units left (N9)

    def unit_price(self, quantity: int) -> int:
        """The price per unit for a line of `quantity`: the sale price when the whole line fits
        in the sale's units left, else the regular price (ADR 0034)."""
        if self.sale is not None and quantity <= self.sale.units_left:
            return self.sale.price_paisa
        return self.price_paisa


def get_offer_infos(
    session: Session, offer_ids: Sequence[uuid.UUID], *, now: datetime | None = None
) -> dict[uuid.UUID, OfferInfo]:
    infos: dict[uuid.UUID, OfferInfo] = {}
    offers = repository.get_offers_with_products(session, list(set(offer_ids)))
    sales = _sale_prices(session, {o.id: o.price_paisa for o in offers}, now or datetime.now(UTC))
    for offer in offers:
        product = offer.variant.product
        infos[offer.id] = OfferInfo(
            offer_id=offer.id,
            product_slug=product.slug,
            name_en=product.name_en,
            name_ne=product.name_ne,
            image=_first_image(product.images),
            variant_attributes=_options(offer.variant),
            seller_id=offer.seller_id,
            price_paisa=offer.price_paisa,
            delivery_fee_paisa=offer.delivery_fee_paisa,
            stock=offer.stock,
            cod_available=offer.cod_available,
            delivery_days_min=offer.delivery_days_min,
            delivery_days_max=offer.delivery_days_max,
            purchasable=offer.is_active and product.deleted_at is None,
            sale=sales.get(offer.id),
        )
    return infos


def replacement_offer(session: Session, offer_id: uuid.UUID) -> OfferInfo | None:
    """For buy again (N2): the cheapest in-stock offer for the same variant, from any seller."""
    original = session.get(Offer, offer_id)
    if original is None:
        return None
    best = repository.cheapest_in_stock_offer(session, original.variant_id)
    return get_offer_infos(session, [best.id]).get(best.id) if best else None


def _first_image(images: list[dict[str, Any]]) -> ImageResponse | None:
    return ImageResponse(**images[0]) if images else None


# --- Price history (pure functions, unit tested) ---------------------------------------------


def _local_day(moment: datetime) -> date:
    return moment.astimezone(KATHMANDU).date()


def _day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=KATHMANDU)


def daily_lowest_prices(
    history: Iterable[repository.PastPrice], *, today: date, days: int = PRICE_HISTORY_DAYS
) -> list[PricePoint]:
    """One point per Kathmandu calendar day: the lowest offer price in force at the end of
    that day. Days before any offer had a price are left out."""
    by_offer: dict[uuid.UUID, list[repository.PastPrice]] = defaultdict(list)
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


def with_todays_price(points: Sequence[PricePoint], price: int | None) -> list[PricePoint]:
    """The points with today's set to what a shopper pays now, before delivery. The history
    records regular prices only, so it misses a running sale, and it does not know who has stock."""
    if not points or price is None:
        return list(points)
    return [*points[:-1], PricePoint(day=points[-1].day, price_paisa=price)]


def is_lowest_in_window(current_price: int | None, points: Sequence[PricePoint]) -> bool:
    """Today's price is the window's lowest, and for a week or more of it the item cost clearly
    more. A few rupees less earn no badge, and neither does a price raised for a day or two."""
    dearest_first = sorted((p.price_paisa for p in points), reverse=True)
    if current_price is None or len(dearest_first) < LOWEST_MIN_DEARER_DAYS:
        return False
    dearer = dearest_first[LOWEST_MIN_DEARER_DAYS - 1]
    return current_price <= dearest_first[-1] and current_price * 100 <= dearer * (
        100 - LOWEST_MIN_DROP_PERCENT
    )


# --- Stock ---------------------------------------------------------------------------------------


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


def mark_sold_out(session: Session, offer_ids: Collection[uuid.UUID]) -> None:
    """The seller found that these are gone, so nobody else can order them. Does not commit."""
    for offer in repository.lock_offers(session, list(offer_ids)):
        offer.stock = 0
    session.flush()


# --- Seller listings: the seller panel (ADR 0010) --------------------------------------------

LOW_STOCK = 5  # an active offer with this many or fewer left is shown as low on stock
MAX_PRICE_PAISA = 100_000_000  # Rs 10,00,000: a typo guard, not a business rule
MAX_DELIVERY_FEE_PAISA = 1_000_000  # Rs 10,000
MAX_STOCK = 100_000
MAX_DELIVERY_DAYS = 30
LISTING_PAGE_SIZE = 25
SKU_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{1,59}$")
ListingView = Literal["all", "low_stock", "hidden", "to_improve"]


class ShopNotFoundError(NotFoundError):
    code = "shop_not_found"
    title = "Shop not found"


class OfferNotFoundError(NotFoundError):
    code = "offer_not_found"
    title = "Listing not found"


class PriceAboveMrpError(DomainError):
    code = "price_above_mrp"
    title = "The price cannot be above the product's MRP (maximum retail price)"


class DeliveryDaysError(DomainError):
    code = "delivery_days_invalid"
    title = "The fastest delivery cannot take longer than the slowest"


class SkuTakenError(ConflictError):
    code = "sku_taken"
    title = "Another product already uses this SKU"


class SizeTakenError(ConflictError):
    code = "size_taken"
    title = "This product already has that size"


class TooManySizesError(DomainError):
    code = "too_many_sizes"
    title = f"A product can have at most {MAX_SIZES} sizes"


class SizesNotYoursError(PermissionDeniedError):
    code = "sizes_not_yours"
    title = "Only the seller who added this product can give it sizes"


class ProductSharedError(ConflictError):
    code = "product_shared"
    title = "Another shop sells this product too, so it cannot be divided into sizes"


@dataclass(frozen=True)
class ListingInfo:
    """One of the seller's offers, with the product it sells."""

    offer_id: uuid.UUID
    product_slug: str
    name_en: str
    name_ne: str | None
    brand: str | None
    sku: str
    category_slug: str
    image: ImageResponse | None
    mrp_paisa: int | None
    price_paisa: int
    delivery_fee_paisa: int
    stock: int
    cod_available: bool
    delivery_days_min: int
    delivery_days_max: int
    is_active: bool
    updated_at: datetime
    photos: tuple[ImageResponse, ...] = ()
    own_product: bool = False  # added by this seller, so they may change its photos
    variant_attributes: dict[str, str] = field(default_factory=dict)  # the size (ADR 0040)
    to_add: tuple[ToAdd, ...] = ()  # what would make the seller's own product better

    @property
    def low_stock(self) -> bool:
        return self.is_active and self.stock <= LOW_STOCK


@dataclass(frozen=True)
class OfferChanges:
    """Fields a seller may change on an offer; None leaves a field as it is."""

    price_paisa: int | None = None
    delivery_fee_paisa: int | None = None
    stock: int | None = None
    cod_available: bool | None = None
    is_active: bool | None = None
    delivery_days_min: int | None = None
    delivery_days_max: int | None = None


@dataclass(frozen=True)
class SizeStock:
    size: str
    stock: int
    sku: str | None = None  # made from the product's own if left out


@dataclass(frozen=True)
class NewListing:
    """A product the catalogue does not have yet, with the seller's offer for it. With sizes there
    is an offer per size, each with its own stock instead of `stock`."""

    name_en: str
    category_slug: str
    price_paisa: int
    stock: int
    sku: str | None = None
    name_ne: str | None = None
    brand: str | None = None
    description: str | None = None
    mrp_paisa: int | None = None
    delivery_fee_paisa: int = 0
    cod_available: bool = True
    delivery_days_min: int = 2
    delivery_days_max: int = 4
    is_active: bool = True
    images: tuple[dict[str, Any], ...] = ()  # uploads already checked (media_service.attach)
    sizes: tuple[SizeStock, ...] = ()


@dataclass(frozen=True)
class ProductFacts:
    """A product's own facts, which a CSV row cannot change once the product exists."""

    mrp_paisa: int | None
    name_en: str
    name_ne: str | None
    brand: str | None
    description: str | None
    category_slug: str
    sizes: frozenset[str] = frozenset()


@dataclass(frozen=True)
class SkuState:
    """What the catalogue knows about a SKU, for one seller (the CSV import's starting point)."""

    sku: str
    size: str | None
    offer: ListingInfo | None  # this seller's offer, if they already sell it
    product: ProductFacts


@dataclass(frozen=True)
class AddOffer:
    """Start selling an existing catalogue product (a SKU another seller listed)."""

    sku: str
    changes: OfferChanges


@dataclass(frozen=True)
class UpdateOffer:
    sku: str
    changes: OfferChanges


NameAndCategory = tuple[str, str]  # the English name in lower case, the category's slug


@dataclass(frozen=True)
class AddSize:
    """One more size of a product this seller added, which an earlier change may have created."""

    product: NameAndCategory
    size: SizeStock
    changes: OfferChanges


ListingChange = NewListing | AddSize | AddOffer | UpdateOffer


def listing_info(offer: Offer) -> ListingInfo:
    variant = offer.variant
    product = variant.product
    own = product.created_by_seller_id == offer.seller_id
    return ListingInfo(
        offer_id=offer.id,
        product_slug=product.slug,
        name_en=product.name_en,
        name_ne=product.name_ne,
        brand=product.brand,
        sku=variant.sku,
        category_slug=product.category.slug,
        image=_first_image(product.images),
        mrp_paisa=product.mrp_paisa,
        price_paisa=offer.price_paisa,
        delivery_fee_paisa=offer.delivery_fee_paisa,
        stock=offer.stock,
        cod_available=offer.cod_available,
        delivery_days_min=offer.delivery_days_min,
        delivery_days_max=offer.delivery_days_max,
        is_active=offer.is_active,
        updated_at=offer.updated_at,
        photos=tuple(ImageResponse(**img) for img in product.images),
        own_product=own,
        variant_attributes=_options(variant),
        to_add=tuple(to_add(product)) if own else (),
    )


@dataclass(frozen=True)
class OfferToForecast:
    offer_id: uuid.UUID
    seller_id: uuid.UUID
    product_slug: str
    stock: int
    listed_at: datetime


def offers_to_forecast(session: Session) -> list[OfferToForecast]:
    """Every offer on sale, for the demand forecaster's batch."""
    return [OfferToForecast(*row) for row in repository.active_offers(session)]


def seller_listings(
    session: Session,
    seller_id: uuid.UUID,
    *,
    q: str | None = None,
    view: ListingView = "all",
    offset: int = 0,
    limit: int = LISTING_PAGE_SIZE,
    whole_products: bool = False,
) -> tuple[list[ListingInfo], int]:
    """A page of the seller's own offers and how many match in total. With `whole_products` it runs
    on past the limit to the last size of the product it would have ended in."""
    offers, total = seller_repository.list_seller_offers(
        session,
        seller_id,
        q=(q or "").strip() or None,
        view=view,
        low_stock=LOW_STOCK,
        limit=limit + MAX_SIZES if whole_products else limit,
        offset=offset,
    )
    if whole_products:
        offers = offers[: _end_of_product(offers, limit)]
    return [listing_info(o) for o in offers], total


def _end_of_product(offers: Sequence[Offer], end: int) -> int:
    while (
        end < len(offers) and offers[end].variant.product_id == offers[end - 1].variant.product_id
    ):
        end += 1
    return end


def listing_counts(session: Session, seller_id: uuid.UUID) -> dict[ListingView, int]:
    every, low, hidden, bare = seller_repository.seller_offer_counts(session, seller_id, LOW_STOCK)
    return {"all": every, "low_stock": low, "hidden": hidden, "to_improve": bare}


def _check_price(price_paisa: int, mrp_paisa: int | None) -> None:
    # MRP is the maximum retail price printed on the pack; selling above it is not allowed.
    if mrp_paisa is not None and price_paisa > mrp_paisa:
        raise PriceAboveMrpError()


def _apply(session: Session, offer: Offer, changes: OfferChanges, now: datetime) -> bool:
    """Apply changes to a locked offer. Returns True if anything changed. A new price gets a
    price-history point, so the product page's 30-day chart shows it."""
    low = changes.delivery_days_min
    high = changes.delivery_days_max
    days_min = offer.delivery_days_min if low is None else low
    days_max = offer.delivery_days_max if high is None else high
    if days_min > days_max:
        raise DeliveryDaysError()
    new_price = changes.price_paisa
    price_changed = new_price is not None and new_price != offer.price_paisa
    if new_price is not None and price_changed:
        _check_price(new_price, offer.variant.product.mrp_paisa)
    changed = False
    for name in (
        "price_paisa",
        "delivery_fee_paisa",
        "stock",
        "cod_available",
        "is_active",
        "delivery_days_min",
        "delivery_days_max",
    ):
        value = getattr(changes, name)
        if value is not None and getattr(offer, name) != value:
            setattr(offer, name, value)
            changed = True
    if price_changed:
        repository.add(
            session, PriceHistory(offer_id=offer.id, price_paisa=offer.price_paisa, recorded_at=now)
        )
    return changed


def update_listing(
    session: Session,
    seller_id: uuid.UUID,
    offer_id: uuid.UUID,
    changes: OfferChanges,
    *,
    now: datetime | None = None,
) -> ListingInfo:
    """Change the seller's own offer. Another seller's offer is "not found", never "forbidden"."""
    offer = seller_repository.lock_seller_offer(session, seller_id, offer_id)
    if offer is None:
        raise OfferNotFoundError()
    if _apply(session, offer, changes, now or datetime.now(UTC)):
        session.flush()
    session.commit()
    return listing_info(offer)


def update_listings(
    session: Session,
    seller_id: uuid.UUID,
    changes: Mapping[uuid.UUID, OfferChanges],
    *,
    now: datetime | None = None,
) -> list[ListingInfo]:
    """Change several of the seller's own offers, such as all sizes of a product: all or none.
    They are locked in id order, as checkout does, so the two can't block each other."""
    moment = now or datetime.now(UTC)
    offers: dict[uuid.UUID, Offer] = {}
    try:
        for offer_id in sorted(changes):
            offer = seller_repository.lock_seller_offer(session, seller_id, offer_id)
            if offer is None:
                raise OfferNotFoundError()
            _apply(session, offer, changes[offer_id], moment)
            offers[offer_id] = offer
        session.flush()
    except DomainError:
        session.rollback()
        raise
    session.commit()
    return [listing_info(offers[offer_id]) for offer_id in changes]


class PhotosNotYoursError(PermissionDeniedError):
    code = "photos_not_yours"
    title = "Only the seller who added this product can change its photos"


def own_product_photos(
    session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID
) -> tuple[str, list[dict[str, Any]]]:
    """The product name and current photos, if this seller added the product (ADR 0023)."""
    offer = seller_repository.lock_seller_offer(session, seller_id, offer_id)
    if offer is None:
        raise OfferNotFoundError()
    product = offer.variant.product
    if product.created_by_seller_id != seller_id:
        raise PhotosNotYoursError()
    return product.name_en, list(product.images)


def set_photos(
    session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID, images: list[dict[str, Any]]
) -> ListingInfo:
    """Replace the product's photos (call own_product_photos first). Commits."""
    offer = seller_repository.lock_seller_offer(session, seller_id, offer_id)
    if offer is None:
        raise OfferNotFoundError()
    offer.variant.product.images = images
    session.commit()
    return listing_info(offer)


def slugify(text: str) -> str:
    """Same rule as scripts/import_catalogue.py."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def _new_slug(session: Session, name: str) -> str:
    base = slugify(name)[:120].strip("-") or "product"
    while True:
        slug = f"{base}-{secrets.token_hex(3)}"
        if not repository.slug_exists(session, slug):
            return slug


def _new_sku(session: Session) -> str:
    while True:
        sku = f"CM-{secrets.token_hex(4).upper()}"
        if not repository.sku_exists(session, sku):
            return sku


def _is_taken(session: Session, sku: str, sizes: Sequence[SizeStock], category_slug: str) -> bool:
    """Whether a SKU that the seller chose is in use. With sizes the SKU of each one counts."""
    skus = [sized_sku(sku, clean_size(s.size, category_slug)) for s in sizes] or [sku]
    return bool(repository.existing_skus(session, [s for s in skus if s]))


def _create(session: Session, seller_id: uuid.UUID, new: NewListing, now: datetime) -> Offer:
    category = repository.get_category_by_slug(session, new.category_slug)
    if category is None:
        raise CategoryNotFoundError()
    if new.delivery_days_min > new.delivery_days_max:
        raise DeliveryDaysError()
    _check_price(new.price_paisa, new.mrp_paisa)
    if new.sku is not None and _is_taken(session, new.sku, new.sizes, category.slug):
        raise SkuTakenError()
    product = Product(
        category_id=category.id,
        slug=_new_slug(session, new.name_en),
        brand=new.brand,
        name_en=new.name_en,
        name_ne=new.name_ne,
        description=new.description,
        mrp_paisa=new.mrp_paisa,
        attributes={"listed_by": "seller"},
        images=list(new.images),
        created_by_seller_id=seller_id,
    )
    repository.add(session, product)
    terms = OfferChanges(
        price_paisa=new.price_paisa,
        delivery_fee_paisa=new.delivery_fee_paisa,
        stock=new.stock,
        cod_available=new.cod_available,
        is_active=new.is_active,
        delivery_days_min=new.delivery_days_min,
        delivery_days_max=new.delivery_days_max,
    )
    sku = new.sku or _new_sku(session)
    if new.sizes:
        return _add_sizes(session, seller_id, product, new.sizes, terms, sku, now)[0]
    variant = ProductVariant(product_id=product.id, sku=sku, attributes={})
    repository.add(session, variant)
    return add_offer(session, seller_id, variant, terms, now)


def _add_sizes(
    session: Session,
    seller_id: uuid.UUID,
    product: Product,
    sizes: Sequence[SizeStock],
    terms: OfferChanges,
    base_sku: str,
    now: datetime,
) -> list[Offer]:
    """A variant per size and the seller's offer for it: the same terms, its own stock."""
    known = {str(v.attributes["size"]) for v in product.variants if "size" in v.attributes}
    if len(known) + len(sizes) > MAX_SIZES:
        raise TooManySizesError()
    offers = []
    for place, item in enumerate(sizes, start=len(known)):
        size = clean_size(item.size, product.category.slug)
        if size in known:
            raise SizeTakenError(f"{size} is already there")
        known.add(size)
        sku = item.sku or sized_sku(base_sku, size)
        if sku is None or repository.sku_exists(session, sku):
            if item.sku:
                raise SkuTakenError()
            sku = _new_sku(session)
        variant = ProductVariant(
            product_id=product.id,
            sku=sku,
            attributes={"size": size},
            position=place,
        )
        repository.add(session, variant)
        offers.append(add_offer(session, seller_id, variant, replace(terms, stock=item.stock), now))
    session.expire(product, ["variants"])
    put_in_order(product.variants)
    return offers


def add_offer(
    session: Session,
    seller_id: uuid.UUID,
    variant: ProductVariant,
    changes: OfferChanges,
    now: datetime,
) -> Offer:
    if changes.price_paisa is None or changes.stock is None:
        raise ValueError("a new offer needs a price and a stock count")
    _check_price(changes.price_paisa, variant.product.mrp_paisa)
    days_min = 2 if changes.delivery_days_min is None else changes.delivery_days_min
    days_max = max(4, days_min) if changes.delivery_days_max is None else changes.delivery_days_max
    if days_min > days_max:
        raise DeliveryDaysError()
    offer = Offer(
        variant_id=variant.id,
        seller_id=seller_id,
        price_paisa=changes.price_paisa,
        delivery_fee_paisa=changes.delivery_fee_paisa or 0,
        stock=changes.stock,
        cod_available=True if changes.cod_available is None else changes.cod_available,
        delivery_days_min=days_min,
        delivery_days_max=days_max,
        is_active=True if changes.is_active is None else changes.is_active,
    )
    repository.add(session, offer)
    repository.add(
        session, PriceHistory(offer_id=offer.id, price_paisa=offer.price_paisa, recorded_at=now)
    )
    offer.variant = variant
    return offer


def create_listing(
    session: Session, seller_id: uuid.UUID, new: NewListing, *, now: datetime | None = None
) -> ListingInfo:
    """A new product and the seller's offer for it, in one transaction. With sizes there is an
    offer for each, and this returns the first."""
    try:
        offer = _create(session, seller_id, new, now or datetime.now(UTC))
    except DomainError:
        session.rollback()
        raise
    session.commit()
    return listing_info(offer)


def add_sizes(
    session: Session,
    seller_id: uuid.UUID,
    offer_id: uuid.UUID,
    sizes: Sequence[SizeStock],
    *,
    now: datetime | None = None,
) -> list[ListingInfo]:
    """Give the seller's own product (more) sizes, on the terms of one of its listings. A product
    without sizes comes in these from now on: they replace the listing it had."""
    offer = seller_repository.lock_seller_offer(session, seller_id, offer_id)
    if offer is None:
        raise OfferNotFoundError()
    product = offer.variant.product
    if product.created_by_seller_id != seller_id:
        raise SizesNotYoursError()
    repository.lock_product(session, product.id)  # two open tabs can't add one size twice
    old = offer.variant
    has_sizes = any(v.attributes for v in product.variants)
    if not has_sizes and any(o.seller_id != seller_id for v in product.variants for o in v.offers):
        raise ProductSharedError()
    terms = OfferChanges(
        price_paisa=offer.price_paisa,
        delivery_fee_paisa=offer.delivery_fee_paisa,
        cod_available=offer.cod_available,
        is_active=offer.is_active,
        delivery_days_min=offer.delivery_days_min,
        delivery_days_max=offer.delivery_days_max,
    )
    ending = sized_sku("", str(old.attributes.get("size", ""))) or ""
    try:
        added = _add_sizes(
            session,
            seller_id,
            product,
            sizes,
            terms,
            old.sku.removesuffix(ending),
            now or datetime.now(UTC),
        )
        if not has_sizes:
            for new in added:
                carry_price_history(session, offer.id, new.id)
            take_away(session, old)
    except DomainError:
        session.rollback()
        raise
    session.commit()
    return [listing_info(o) for o in added]


def category_slugs(session: Session) -> set[str]:
    return repository.category_slugs(session)


def sku_states(session: Session, seller_id: uuid.UUID, skus: Sequence[str]) -> dict[str, SkuState]:
    """For each SKU the catalogue knows: its MRP and this seller's offer, if any."""
    variants = repository.variants_by_skus(session, list(skus))
    offers = {
        o.variant_id: o
        for o in seller_repository.seller_offers_for_variants(
            session, seller_id, [v.id for v in variants]
        )
    }
    states = {}
    for v in variants:
        offer = offers.get(v.id)
        if offer is not None:
            offer.variant = v
        states[v.sku] = SkuState(
            sku=v.sku,
            size=v.attributes.get("size"),
            offer=listing_info(offer) if offer is not None else None,
            product=_facts(v.product),
        )
    return states


def _facts(product: Product) -> ProductFacts:
    return ProductFacts(
        mrp_paisa=product.mrp_paisa,
        name_en=product.name_en,
        name_ne=product.name_ne,
        brand=product.brand,
        description=product.description,
        category_slug=product.category.slug,
        sizes=frozenset(str(v.attributes["size"]) for v in product.variants if v.attributes),
    )


def _own_products(
    session: Session, seller_id: uuid.UUID, names: Collection[str]
) -> dict[NameAndCategory, Product]:
    found = seller_repository.own_products(session, seller_id, names)
    return {(p.name_en.lower(), p.category.slug): p for p in found}


def own_products(
    session: Session, seller_id: uuid.UUID, names: Collection[str]
) -> dict[NameAndCategory, ProductFacts]:
    """The products this seller added under one of these names."""
    return {
        key: _facts(product) for key, product in _own_products(session, seller_id, names).items()
    }


def taken_skus(session: Session, skus: Sequence[str]) -> set[str]:
    """SKUs already used by any product, including ones removed from the shop."""
    return repository.existing_skus(session, list(skus))


def _add_size(session: Session, seller_id: uuid.UUID, change: AddSize, now: datetime) -> None:
    product = _own_products(session, seller_id, [change.product[0]]).get(change.product)
    if product is None:
        raise ProductNotFoundError()
    repository.lock_product(session, product.id)
    session.expire(product, ["variants"])
    _add_sizes(session, seller_id, product, [change.size], change.changes, "", now)


def apply_listing_changes(
    session: Session,
    seller_id: uuid.UUID,
    changes: Sequence[ListingChange],
    *,
    now: datetime | None = None,
) -> None:
    """Apply a checked CSV import in one transaction: all rows or none."""
    moment = now or datetime.now(UTC)
    skus = [c.sku for c in changes if isinstance(c, AddOffer | UpdateOffer)]
    variants = {v.sku: v for v in repository.variants_by_skus(session, skus)}
    locked = {
        o.variant_id: o
        for o in seller_repository.seller_offers_for_variants(
            session, seller_id, [v.id for v in variants.values()], lock=True
        )
    }
    try:
        for change in changes:
            if isinstance(change, NewListing):
                _create(session, seller_id, change, moment)
                continue
            if isinstance(change, AddSize):
                _add_size(session, seller_id, change, moment)
                continue
            variant = variants.get(change.sku)
            if variant is None:
                raise ProductNotFoundError()
            offer = locked.get(variant.id)
            if isinstance(change, AddOffer) and offer is None:
                add_offer(session, seller_id, variant, change.changes, moment)
                continue
            # An AddOffer whose offer appeared between the check and the apply is an update.
            if offer is None:
                raise OfferNotFoundError()
            offer.variant = variant
            _apply(session, offer, change.changes, moment)
        session.flush()
    except Exception:
        session.rollback()
        raise
    session.commit()


# --- Admin panel (ADR 0011) ------------------------------------------------------------------


def offer_counts_by_seller(
    session: Session, seller_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, int]]:
    """(all listings, listings buyers can see) per seller."""
    return seller_repository.offer_counts_by_seller(session, list(seller_ids))


def hide_seller_offers(session: Session, seller_id: uuid.UUID) -> int:
    """Hide all of a seller's listings from buyers (a rejected seller). Does not commit."""
    return seller_repository.hide_seller_offers(session, seller_id)


# --- Deals backed by price history (Nepal roadmap N8) -------------------------------------------

DEAL_WINDOW_DAYS = 30
DEAL_MIN_HISTORY_DAYS = 7
DEAL_MIN_DROP_PERCENT = 10
SMALL_DROP_MIN_PERCENT = 5

# "deal": 10% or more below the usual price. "small": 5 to 9%, too little to call a deal.
DropSize = Literal["deal", "small"]


@dataclass(frozen=True)
class _Deal:
    offer_id: uuid.UUID
    product_id: uuid.UUID
    seller_id: uuid.UUID
    price_paisa: int
    usual_paisa: int
    delivery_fee_paisa: int

    @property
    def landed_paisa(self) -> int:
        return self.price_paisa + self.delivery_fee_paisa

    @property
    def drop_percent(self) -> int:
        return (self.usual_paisa - self.price_paisa) * 100 // self.usual_paisa

    @property
    def saving_paisa(self) -> int:
        return self.usual_paisa - self.price_paisa


def usual_price(points: Sequence[tuple[datetime, int]], now: datetime) -> int | None:
    """The median of the price in force at each of the last 30 day marks (now, now - 1 day, ...),
    counting only marks after the first recorded price. None with under 7 days of history."""
    ordered = sorted(points)
    if not ordered or ordered[0][0] > now - timedelta(days=DEAL_MIN_HISTORY_DAYS):
        return None
    samples: list[int] = []
    for days in range(DEAL_WINDOW_DAYS):
        mark = now - timedelta(days=days)
        in_force = [price for at, price in ordered if at <= mark]
        if in_force:
            samples.append(in_force[-1])
    samples.sort()
    return samples[(len(samples) - 1) // 2]  # the lower median: a price that really was charged


def _is_drop(price: int, before: int) -> bool:
    return price * 100 <= before * (100 - SMALL_DROP_MIN_PERCENT)


def _price_drops(
    session: Session, now: datetime, category_ids: list[uuid.UUID] | None = None
) -> list[_Deal]:
    """Every product's biggest real price drop, of 5% or more. A drop does not count while another
    seller has the same thing for less, delivery included."""
    since = now - timedelta(days=DEAL_WINDOW_DAYS)
    candidates = repository.deal_candidates(
        session, since=since, at=now, least_drop=SMALL_DROP_MIN_PERCENT, category_ids=category_ids
    )
    history: dict[uuid.UUID, list[tuple[datetime, int]]] = defaultdict(list)
    for row in repository.price_history_since(session, [c.offer_id for c in candidates], since):
        history[row.offer_id].append((row.recorded_at, row.price_paisa))
    sales = _sale_prices(session, {c.offer_id: c.price_paisa for c in candidates}, now)
    drops: list[tuple[uuid.UUID, _Deal]] = []
    for c in candidates:
        price = sales[c.offer_id].price_paisa if c.offer_id in sales else c.price_paisa
        points = history[c.offer_id]
        if not _is_drop(price, max((paid for _, paid in points), default=0)):
            continue  # most offers: no need for their median
        usual = usual_price(points, now)
        if usual is None or not _is_drop(price, usual):
            continue
        deal = _Deal(c.offer_id, c.product_id, c.seller_id, price, usual, c.delivery_fee_paisa)
        drops.append((c.variant_id, deal))
    cheapest = repository.cheapest_landed(session, {variant_id for variant_id, _ in drops}, now)
    best: dict[uuid.UUID, _Deal] = {}
    for variant_id, deal in drops:
        if deal.landed_paisa > cheapest.get(variant_id, deal.landed_paisa):
            continue
        current = best.get(deal.product_id)
        if current is None or deal.drop_percent > current.drop_percent:
            best[deal.product_id] = deal  # one card per product: its biggest real drop
    return sorted(best.values(), key=lambda d: (-d.saving_paisa, d.price_paisa, str(d.offer_id)))


DealSort = Literal["discount", "price_asc", "price_desc"]


def list_deals(
    session: Session,
    *,
    drop: DropSize = "deal",
    sort: DealSort = "discount",
    limit: int = 24,
    cursor: str | None = None,
    category: str | None = None,
    now: datetime | None = None,
) -> DealPage:
    """Offers at least 10% below their own 30-day median price, the most rupees saved first. A
    smaller drop is listed apart, and only for a product without a deal."""
    now = now or datetime.now(UTC)
    offset = decode_cursor(cursor)
    limit = max(1, min(limit, MAX_PAGE_SIZE))
    category_ids = _category_ids(session, category) if category is not None else None
    found = [
        deal
        for deal in _price_drops(session, now, category_ids)
        if (deal.drop_percent >= DEAL_MIN_DROP_PERCENT) == (drop == "deal")
    ]
    if sort != "discount":
        found.sort(key=lambda deal: deal.landed_paisa, reverse=sort == "price_desc")
    page = found[offset : offset + limit]
    rows = {
        r.product.id: r
        for r in repository.products_by_ids(session, [d.product_id for d in page], now)
    }
    shops = users_service.get_seller_summaries(session, list({d.seller_id for d in page}))
    items = [
        DealItem(
            product=_summary(rows[d.product_id]),
            offer_id=d.offer_id,
            seller_name=shop.business_name if (shop := shops.get(d.seller_id)) else "",
            price_paisa=d.price_paisa,
            delivery_fee_paisa=d.delivery_fee_paisa,
            usual_price_paisa=d.usual_paisa,
            drop_percent=d.drop_percent,
        )
        for d in page
        if d.product_id in rows
    ]
    more = offset + limit < len(found)
    return DealPage(items=items, next_cursor=encode_cursor(offset + limit) if more else None)


# --- Festival sales (Nepal roadmap N9, ADR 0034) -----------------------------------------------

SALE_MIN_DROP_PERCENT = 5


@dataclass(frozen=True)
class SalePrice:
    sale_offer_id: uuid.UUID
    price_paisa: int
    units_left: int
    event_slug: str = ""
    event_name_en: str = ""
    event_name_ne: str | None = None
    ends_at: datetime | None = None


class SaleNotFoundError(NotFoundError):
    code = "sale_not_found"
    title = "Sale not found"


class SaleClosedError(ConflictError):
    code = "sale_closed"
    title = "This sale is over"


class SalePriceTooHighError(DomainError):
    status_code = 422
    code = "sale_price_too_high"
    title = "A sale price must be at least 5% below the current price"


class AlreadyInSaleError(ConflictError):
    code = "already_in_sale"
    title = "This listing is already in the sale"


class SaleSoldOutError(ConflictError):
    code = "sale_sold_out"
    title = "The sale price just sold out. Check the new total and place the order again."


def _sale_prices(
    session: Session, regular: Mapping[uuid.UUID, int], at: datetime
) -> dict[uuid.UUID, SalePrice]:
    """The lowest running sale price for each offer, only where it is below the regular price."""
    best: dict[uuid.UUID, SalePrice] = {}
    for so, ev in repository.running_sale_offers(session, list(regular), at):
        if so.sale_price_paisa >= regular[so.offer_id]:
            continue
        current = best.get(so.offer_id)
        if current is None or so.sale_price_paisa < current.price_paisa:
            best[so.offer_id] = SalePrice(
                so.id,
                so.sale_price_paisa,
                so.unit_cap - so.units_sold,
                event_slug=ev.slug,
                event_name_en=ev.name_en,
                event_name_ne=ev.name_ne,
                ends_at=min(ev.ends_at, ev.ended_at) if ev.ended_at else ev.ends_at,
            )
    return best


def current_price(session: Session, offer_id: uuid.UUID, at: datetime | None = None) -> int:
    """What one unit of this offer costs at `at`: a running sale's price, else the regular one."""
    offer = session.get(Offer, offer_id)
    if offer is None:
        raise OfferNotFoundError()
    sale = _sale_prices(session, {offer.id: offer.price_paisa}, at or datetime.now(UTC))
    return sale[offer.id].price_paisa if offer.id in sale else offer.price_paisa


def claim_sale_units(
    session: Session,
    lines: Mapping[uuid.UUID, tuple[int, int]],
    *,
    now: datetime | None = None,
) -> None:
    """At checkout, after reserve_stock: count the units of each line (offer -> (quantity, unit
    price)) charged at a sale price against the sale's cap, under a row lock. A line priced at
    a sale price that has since sold out or ended raises SaleSoldOutError, so the order is not
    placed at a price that no longer exists."""
    at = now or datetime.now(UTC)
    locked = repository.running_sale_offers(session, list(lines), at, lock=True)
    by_offer: dict[uuid.UUID, list[SaleOffer]] = defaultdict(list)
    for so, _ in locked:
        by_offer[so.offer_id].append(so)
    for offer_id, (quantity, unit_price) in lines.items():
        offer = session.get(Offer, offer_id)
        if offer is None or unit_price == offer.price_paisa:
            continue  # charged the regular price: nothing to claim
        sale = next(
            (
                so
                for so in sorted(by_offer[offer_id], key=lambda so: so.sale_price_paisa)
                if so.sale_price_paisa == unit_price
            ),
            None,
        )
        if sale is None or sale.units_sold + quantity > sale.unit_cap:
            raise SaleSoldOutError()
        sale.units_sold += quantity
    session.flush()


def _sale_status(event: SaleEvent, at: datetime) -> SaleStatus:
    end = min(event.ends_at, event.ended_at) if event.ended_at else event.ends_at
    if at >= end:
        return "ended"
    return "running" if at >= event.starts_at else "upcoming"


def _sale_out(event: SaleEvent, at: datetime) -> SaleEventOut:
    end = min(event.ends_at, event.ended_at) if event.ended_at else event.ends_at
    return SaleEventOut(
        theme=cast(SaleTheme, event.theme),
        id=event.id,
        slug=event.slug,
        name_en=event.name_en,
        name_ne=event.name_ne,
        starts_at=event.starts_at,
        ends_at=end,
        status=_sale_status(event, at),
    )


def create_sale(
    session: Session, admin_id: uuid.UUID, body: SaleEventIn, *, now: datetime | None = None
) -> SaleEvent:
    """Admin: a new sale event. Committed by the caller (admin service, audited)."""
    at = now or datetime.now(UTC)
    if body.ends_at <= at:
        raise SaleClosedError()
    base = slugify(body.name_en)[:120].strip("-") or "sale"
    slug = base
    while repository.sale_slug_exists(session, slug):
        slug = f"{base}-{secrets.token_hex(2)}"
    event = SaleEvent(
        theme=body.theme,
        slug=slug,
        name_en=body.name_en,
        name_ne=body.name_ne,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        created_by=admin_id,
    )
    session.add(event)
    session.flush()
    return event


def edit_sale(session: Session, event_id: uuid.UUID, body: SaleEventIn) -> SaleEvent:
    """Preserve shared URLs and seller enrollments. Only future events can move."""
    event = session.get(SaleEvent, event_id, with_for_update=True, populate_existing=True)
    if event is None:
        raise SaleNotFoundError()
    now = datetime.now(UTC)
    if _sale_status(event, now) != "upcoming" or body.starts_at <= now:
        raise SaleClosedError()
    if "theme" in body.model_fields_set:
        event.theme = body.theme
    event.name_en = body.name_en
    event.name_ne = body.name_ne
    event.starts_at = body.starts_at
    event.ends_at = body.ends_at
    session.flush()
    return event


def set_sale_theme(
    session: Session, event_id: uuid.UUID, body: SaleThemeIn
) -> tuple[SaleEvent, str]:
    """The artwork and the names, also while a sale runs: they never alter its terms (dates,
    prices, units) or its link. Returns the sale and the English name it had before."""
    event = session.get(SaleEvent, event_id, with_for_update=True, populate_existing=True)
    if event is None:
        raise SaleNotFoundError()
    if _sale_status(event, datetime.now(UTC)) == "ended":
        raise SaleClosedError()
    before = event.name_en
    event.theme = body.theme
    if body.name_en is not None:
        event.name_en = body.name_en
    if "name_ne" in body.model_fields_set:
        event.name_ne = body.name_ne
    session.flush()
    return event, before


def end_sale(session: Session, event_id: uuid.UUID, *, now: datetime | None = None) -> SaleEvent:
    """Admin: end a sale now. Ending an ended sale changes nothing."""
    at = now or datetime.now(UTC)
    event = repository.sale_event(session, event_id)
    if event is None:
        raise SaleNotFoundError()
    if _sale_status(event, at) != "ended":
        event.ended_at = at
        session.flush()
    return event


def sale_out(event: SaleEvent, now: datetime | None = None) -> SaleEventOut:
    return _sale_out(event, now or datetime.now(UTC))


def list_sales_admin(session: Session) -> list[AdminSaleOut]:
    at = datetime.now(UTC)
    events = repository.recent_sale_events(session)
    counts = repository.sale_counts(session, [event.id for event in events])
    result = []
    for event in events:
        offers, sellers = counts.get(event.id, (0, 0))
        result.append(
            AdminSaleOut(
                **_sale_out(event, at).model_dump(), offer_count=offers, seller_count=sellers
            )
        )
    return result


def current_sales(session: Session) -> list[CurrentSaleOut]:
    """Running and upcoming sales, soonest first, each with what a buyer could buy in it now:
    the home hero and banner only link to a sale that has something to buy."""
    at = datetime.now(UTC)
    events = repository.open_sale_events(session, at, limit=5)
    available = repository.available_sale_offer_counts(session, [e.id for e in events])
    return [
        CurrentSaleOut(**_sale_out(e, at).model_dump(), available_offers=available.get(e.id, 0))
        for e in events
    ]


def _one_per_product(
    rows: Sequence[tuple[SaleOffer, Offer]],
) -> dict[tuple[uuid.UUID, uuid.UUID], tuple[SaleOffer, Offer, int]]:
    """A seller's product once, however many of its sizes are in the sale: the size with the
    lowest sale price, and the units left of every size at that price."""
    listed: dict[tuple[uuid.UUID, uuid.UUID], tuple[SaleOffer, Offer, int]] = {}
    for so, o in sorted(rows, key=lambda row: (row[0].sale_price_paisa, row[1].id)):
        key = (o.variant.product_id, o.seller_id)
        units = min(o.stock, so.unit_cap - so.units_sold)
        if key not in listed:
            listed[key] = (so, o, units)
        elif so.sale_price_paisa == listed[key][0].sale_price_paisa:
            first, first_offer, so_far = listed[key]
            listed[key] = (first, first_offer, so_far + units)
    return listed


def sale_page(session: Session, slug: str) -> SalePageOut:
    event = repository.sale_event_by_slug(session, slug)
    if event is None:
        raise SaleNotFoundError()
    at = datetime.now(UTC)
    if _sale_status(event, at) == "ended":
        return SalePageOut(event=_sale_out(event, at), items=[])
    rows = [
        (so, o)
        for so, o in repository.sale_offers_of(session, event.id)
        if so.sale_price_paisa < o.price_paisa and so.units_sold < so.unit_cap
    ]
    product_ids = list({o.variant.product_id for _, o in rows})
    products = {r.product.id: r for r in repository.products_by_ids(session, product_ids, at)}
    shops = users_service.get_seller_summaries(session, list({o.seller_id for _, o in rows}))
    items = [
        SaleItem(
            product=_summary(products[product_id]),
            offer_id=o.id,
            seller_name=shop.business_name if (shop := shops.get(seller_id)) else "",
            sale_price_paisa=so.sale_price_paisa,
            regular_price_paisa=o.price_paisa,
            delivery_fee_paisa=o.delivery_fee_paisa,
            units_left=units_left,
        )
        for (product_id, seller_id), (so, o, units_left) in _one_per_product(rows).items()
        if product_id in products
    ]
    items.sort(
        key=lambda i: (
            -(i.regular_price_paisa - i.sale_price_paisa) * 10_000 // i.regular_price_paisa,
            i.product.name_en,
        )
    )
    return SalePageOut(event=_sale_out(event, at), items=items[:200])


def opt_in_sale(
    session: Session,
    seller_id: uuid.UUID,
    event_id: uuid.UUID,
    body: SaleOfferIn,
    *,
    now: datetime | None = None,
) -> list[SellerSaleOffer]:
    """Seller: put one of their own offers in a sale at their own price (D3), or the offers for all
    sizes of the product: every one that is not in it yet, or none."""
    at = now or datetime.now(UTC)
    event = repository.sale_event(session, event_id)
    if event is None:
        raise SaleNotFoundError()
    if _sale_status(event, at) == "ended":
        raise SaleClosedError()
    if body.all_sizes:
        found = seller_repository.lock_all_sizes(session, seller_id, body.offer_id)
    else:
        offer = seller_repository.lock_seller_offer(session, seller_id, body.offer_id)
        found = [offer] if offer is not None else []
    offers = [o for o in found if o.is_active]
    if not offers:
        raise OfferNotFoundError()
    joined = repository.offers_in_sale(session, event.id, [o.id for o in offers])
    offers = [o for o in offers if o.id not in joined]
    if not offers:
        raise AlreadyInSaleError()
    lowest = min(o.price_paisa for o in offers)
    if body.sale_price_paisa * 100 > lowest * (100 - SALE_MIN_DROP_PERCENT):
        raise SalePriceTooHighError()
    rows = [
        SaleOffer(
            event_id=event.id,
            offer_id=o.id,
            sale_price_paisa=body.sale_price_paisa,
            unit_cap=body.unit_cap,
        )
        for o in offers
    ]
    session.add_all(rows)
    session.commit()
    return [_seller_sale_offer(row, o) for row, o in zip(rows, offers, strict=True)]


def _seller_sale_offer(row: SaleOffer, offer: Offer) -> SellerSaleOffer:
    return SellerSaleOffer(
        offer_id=offer.id,
        product_slug=offer.variant.product.slug,
        product_name=offer.variant.product.name_en,
        variant_attributes=_options(offer.variant),
        sale_price_paisa=row.sale_price_paisa,
        regular_price_paisa=offer.price_paisa,
        unit_cap=row.unit_cap,
        units_sold=row.units_sold,
    )


def seller_sales(session: Session, seller_id: uuid.UUID) -> list[SellerSaleOut]:
    """Seller: sales open to join (running or upcoming), each with the seller's offers in it."""
    at = datetime.now(UTC)
    events = repository.open_sale_events(session, at)
    mine: dict[uuid.UUID, list[SellerSaleOffer]] = defaultdict(list)
    for so, offer in repository.seller_sale_offers(session, seller_id, [e.id for e in events]):
        mine[so.event_id].append(_seller_sale_offer(so, offer))
    return [SellerSaleOut(event=_sale_out(e, at), offers=mine[e.id]) for e in events]


# --- Category pages and admin categories (Nepal roadmap N10) -----------------------------------


class CategorySlugTakenError(ConflictError):
    code = "category_slug_taken"
    title = "A category with this name already exists here"


class CategoryInUseError(ConflictError):
    code = "category_in_use"
    title = "This category still has products or subcategories. Hide it instead."


class CategoryParentError(DomainError):
    status_code = 422
    code = "category_parent_invalid"
    title = "A subcategory goes under a top-level category"


class CategoryReorderError(DomainError):
    status_code = 422
    code = "category_reorder_invalid"
    title = "Reorder all the categories at one level, each once"


def _visible(cat: Category) -> bool:
    return not cat.is_hidden and (cat.parent is None or not cat.parent.is_hidden)


def _category_ids(session: Session, slug: str) -> list[uuid.UUID]:
    """A visible category and its visible subcategories, for a filter. Hidden is unknown."""
    cat = repository.get_category_by_slug(session, slug)
    if cat is None or not _visible(cat):
        raise CategoryNotFoundError()
    return [cat.id, *repository.child_category_ids(session, cat.id)]


def category_page(session: Session, slug: str) -> CategoryPage:
    cat = repository.get_category_by_slug(session, slug)
    if cat is None or not _visible(cat):
        raise CategoryNotFoundError()
    return CategoryPage(
        category=_categories(session)[1][cat.slug],
        parent=CategoryRef.model_validate(cat.parent) if cat.parent else None,
    )


def admin_categories(session: Session) -> list[AdminCategory]:
    """Every category, hidden ones too: each top-level one followed by its subcategories."""
    rows = repository.list_categories(session)
    counts = repository.category_product_counts(session)

    def out(c: Category) -> AdminCategory:
        return AdminCategory(
            id=c.id,
            slug=c.slug,
            name_en=c.name_en,
            name_ne=c.name_ne,
            parent_slug=c.parent.slug if c.parent else None,
            sort_order=c.sort_order,
            is_hidden=c.is_hidden,
            product_count=counts.get(c.id, 0),
        )

    result: list[AdminCategory] = []
    for top in (c for c in rows if c.parent_id is None):
        result.append(out(top))
        result.extend(out(c) for c in rows if c.parent_id == top.id)
    return result


def create_category(session: Session, body: CategoryIn) -> Category:
    """Admin: a new category, last among its siblings. Committed by the caller (audited)."""
    parent: Category | None = None
    if body.parent_slug is not None:
        parent = repository.get_category_by_slug(session, body.parent_slug)
        if parent is None:
            raise CategoryNotFoundError()
        if parent.parent_id is not None:
            raise CategoryParentError()
    base = slugify(body.name_en)[:60].strip("-") or "category"
    slug = f"{parent.slug}-{base}" if parent else base
    if repository.get_category_by_slug(session, slug) is not None:
        raise CategorySlugTakenError()
    siblings = [
        c for c in repository.list_categories(session) if c.parent_id == (parent and parent.id)
    ]
    cat = Category(
        parent_id=parent.id if parent else None,
        slug=slug[:80],
        name_en=body.name_en,
        name_ne=body.name_ne,
        sort_order=max((c.sort_order for c in siblings), default=0) + 10,
    )
    session.add(cat)
    session.flush()
    return cat


def update_category(
    session: Session, category_id: uuid.UUID, body: CategoryUpdate
) -> tuple[Category, dict[str, Any]]:
    """Admin: rename (en/ne) or hide/show. Returns the category and what changed."""
    cat = repository.get_category(session, category_id)
    if cat is None:
        raise CategoryNotFoundError()
    changed: dict[str, Any] = {}
    for field_name in ("name_en", "name_ne", "is_hidden"):
        if field_name not in body.model_fields_set:
            continue
        value = getattr(body, field_name)
        if field_name in ("name_en", "is_hidden") and value is None:
            continue  # these cannot be cleared
        if getattr(cat, field_name) != value:
            changed[field_name] = value
            setattr(cat, field_name, value)
    session.flush()
    return cat, changed


def reorder_categories(session: Session, ids: list[uuid.UUID]) -> list[Category]:
    """Admin: put sibling categories in this order. Every sibling, each once."""
    rows = {c.id: c for c in repository.list_categories(session)}
    chosen = [rows.get(i) for i in ids]
    if any(c is None for c in chosen) or len(set(ids)) != len(ids):
        raise CategoryReorderError()
    found = [c for c in chosen if c is not None]
    parents = {c.parent_id for c in found}
    siblings = {c.id for c in rows.values() if c.parent_id in parents}
    if len(parents) != 1 or siblings != set(ids):
        raise CategoryReorderError()
    for n, cat in enumerate(found, start=1):
        cat.sort_order = n * 10
    session.flush()
    return found


def delete_category(session: Session, category_id: uuid.UUID) -> Category:
    """Admin: delete an empty category. One with products or subcategories can only be hidden."""
    cat = repository.get_category(session, category_id)
    if cat is None:
        raise CategoryNotFoundError()
    if repository.category_product_counts(session).get(cat.id) or repository.child_category_ids(
        session, cat.id
    ):
        raise CategoryInUseError()
    session.delete(cat)
    session.flush()
    return cat
