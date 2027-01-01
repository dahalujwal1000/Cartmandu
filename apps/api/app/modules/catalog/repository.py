"""Database access for the catalogue. No business rules here."""

import re
import uuid
from collections.abc import Collection, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Any, NamedTuple, cast

from sqlalchemy import (
    ARRAY,
    ColumnElement,
    Float,
    Select,
    SQLColumnExpression,
    Subquery,
    Uuid,
    and_,
    any_,
    case,
    delete,
    exists,
    func,
    literal,
    or_,
    select,
    true,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session, aliased, joinedload

from app.core.db import for_update
from app.modules.catalog.models import (
    Category,
    Offer,
    PriceHistory,
    Product,
    ProductVariant,
    SaleEvent,
    SaleOffer,
)
from app.modules.catalog.schemas import ProductSort
from app.modules.catalog.search_match import (
    SearchMatch,
    for_whom,
    is_none_of,
    telling,
    term_matches,
    term_score,
)


@dataclass(frozen=True)
class ProductRow:
    product: Product
    best_price_paisa: int | None
    offer_count: int
    total_stock: int
    cod_available: bool


def list_categories(session: Session) -> Sequence[Category]:
    return session.scalars(select(Category).order_by(Category.sort_order, Category.name_en)).all()


def visible_categories(session: Session) -> Sequence[Category]:
    """Categories not hidden, whose parent (if any) is not hidden either (N10)."""
    parent = aliased(Category)
    return session.scalars(
        select(Category)
        .outerjoin(parent, parent.id == Category.parent_id)
        .where(
            Category.is_hidden.is_(False),
            or_(parent.id.is_(None), parent.is_hidden.is_(False)),
        )
        .order_by(Category.sort_order, Category.name_en)
    ).all()


def get_category(session: Session, category_id: uuid.UUID) -> Category | None:
    return session.get(Category, category_id)


def category_product_counts(session: Session) -> dict[uuid.UUID, int]:
    """Products per category, counting withdrawn ones too (they still point at it)."""
    rows = session.execute(
        select(Product.category_id, func.count()).group_by(Product.category_id)
    ).all()
    return {cat_id: int(n) for cat_id, n in rows}


def listed_product_counts(session: Session) -> Sequence[tuple[uuid.UUID, uuid.UUID | None, int]]:
    """(category, its parent, products on the shelf) for every category that has products of its
    own, hidden ones too: their products are still in the parent's list."""
    rows = session.execute(
        select(Category.id, Category.parent_id, func.count())
        .join(Product, Product.category_id == Category.id)
        .where(Product.deleted_at.is_(None))
        .group_by(Category.id)
    ).all()
    return [(cat_id, parent_id, int(n)) for cat_id, parent_id, n in rows]


def get_category_by_slug(session: Session, slug: str) -> Category | None:
    return session.scalar(select(Category).where(Category.slug == slug))


def child_category_ids(session: Session, parent_id: uuid.UUID) -> list[uuid.UUID]:
    return list(session.scalars(select(Category.id).where(Category.parent_id == parent_id)))


def _sale_prices(at: datetime) -> Subquery:
    """The lowest running sale price of every offer with sale units left (ADR 0034)."""
    return (
        select(SaleOffer.offer_id, func.min(SaleOffer.sale_price_paisa).label("price"))
        .join(SaleEvent, SaleEvent.id == SaleOffer.event_id)
        .where(SaleOffer.units_sold < SaleOffer.unit_cap, _sale_running(at))
        .group_by(SaleOffer.offer_id)
        .subquery()
    )


def _landed_price(sale: Subquery) -> ColumnElement[int]:
    """What one unit of an offer costs, delivery included. `sale` is `_sale_prices`, outer
    joined: LEAST skips the NULL of an offer that is in no sale."""
    return func.least(Offer.price_paisa, sale.c.price) + Offer.delivery_fee_paisa


def _size() -> ColumnElement[str]:
    return cast(ColumnElement[str], ProductVariant.attributes["size"].astext)


def _in_size(sizes: Sequence[str]) -> ColumnElement[bool]:
    return and_(_size().in_(sizes), Offer.stock > 0)


def _offer_stats(
    at: datetime, sizes: Sequence[str] = ()
) -> Select[tuple[uuid.UUID, int, int, int, bool]]:
    """Per product, over active offers: best price, how many sellers, total stock, any COD.

    The best price is what a shopper pays for one unit at `at`, delivery included: a running
    sale price counts, and a seller without stock only sets it when nobody has stock. With
    `sizes`, only offers with stock in one of them count.
    """
    sale = _sale_prices(at)
    landed = _landed_price(sale)
    buyable = func.min(landed).filter(Offer.stock > 0)
    return (
        select(
            ProductVariant.product_id.label("product_id"),
            func.coalesce(buyable, func.min(landed)).label("best_price"),
            # Sellers, not listings: a seller has one listing per size.
            func.count(Offer.seller_id.distinct()).label("offer_count"),
            func.coalesce(func.sum(Offer.stock), 0).label("total_stock"),
            func.bool_or(Offer.cod_available).label("cod_available"),
        )
        .join(Offer, Offer.variant_id == ProductVariant.id)
        .outerjoin(sale, sale.c.offer_id == Offer.id)
        .where(Offer.is_active.is_(True), _in_size(sizes) if sizes else true())
        .group_by(ProductVariant.product_id)
    )


def _product_rows(at: datetime, sizes: Sequence[str] = ()) -> tuple[Select[Any], Any]:
    """Live products with their offer stats at `at`: the rows behind every product card. With
    `sizes`, what the card says is about those sizes."""
    stats = _offer_stats(at, sizes).subquery()
    query = (
        select(
            Product,
            stats.c.best_price,
            func.coalesce(stats.c.offer_count, 0),
            func.coalesce(stats.c.total_stock, 0),
            func.coalesce(stats.c.cod_available, False),
        )
        .outerjoin(stats, stats.c.product_id == Product.id)
        .where(Product.deleted_at.is_(None))
    )
    return query, stats


def product_names(session: Session, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, tuple[str, str]]:
    if not ids:
        return {}
    rows = session.execute(
        select(Product.id, Product.slug, Product.name_en).where(Product.id.in_(list(ids)))
    ).all()
    return {pid: (slug, name) for pid, slug, name in rows}


def products_by_slugs(session: Session, slugs: Sequence[str], at: datetime) -> list[ProductRow]:
    if not slugs:
        return []
    query, _ = _product_rows(at)
    rows = session.execute(query.where(Product.slug.in_(list(slugs)))).all()
    return [ProductRow(*row) for row in rows]


@dataclass(frozen=True)
class ProductFilters:
    search: Sequence[Sequence[str]] = ()
    match: SearchMatch = "all"
    typing: bool = False  # the search is still being typed, so words may be unfinished
    not_meant: Sequence[str] = ()  # things that only have the word in their name
    category_ids: list[uuid.UUID] | None = None
    min_price: int | None = None
    max_price: int | None = None
    min_rating: int | None = None
    brands: Sequence[str] = ()
    sizes: Sequence[str] = ()  # in stock in any of them
    seller_id: uuid.UUID | None = None  # products this seller has on sale (shop page)
    min_discount: int | None = None  # percent below the printed price (MRP), in stock


def _offered(f: ProductFilters) -> ColumnElement[bool]:
    """The seller asked for has the product on sale; in a size asked for, with stock."""
    offers = (
        select(Offer.id)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .where(ProductVariant.product_id == Product.id, Offer.is_active.is_(True))
    )
    if f.seller_id is not None:
        offers = offers.where(Offer.seller_id == f.seller_id)
    if f.sizes:
        offers = offers.where(_in_size(f.sizes))
    return offers.exists()


def _filtered(
    query: Select[Any], stats: Any, f: ProductFilters
) -> tuple[Select[Any], ColumnElement[float]]:
    relevance: ColumnElement[float] = literal(0.0)
    if f.search:
        similar = f.match == "similar"
        words = f.search if f.match == "all" else telling(f.search)
        matches = [term_matches(terms, similar=similar, starts=f.typing) for terms in words]
        query = query.where(and_(*matches) if f.match == "all" else or_(*matches))
        relevance = sum(
            (term_score(terms, starts=f.typing or similar) for terms in f.search),
            start=literal(0.0),
        )
        query = query.where(*for_whom(f.search))
        if f.not_meant and not f.typing and not similar:
            query = query.where(is_none_of(f.not_meant))
    if f.category_ids is not None:
        query = query.where(Product.category_id.in_(f.category_ids))
    if f.min_price is not None:
        query = query.where(stats.c.best_price >= f.min_price)
    if f.max_price is not None:
        query = query.where(stats.c.best_price <= f.max_price)
    if f.min_rating is not None:
        # average >= min_rating, without a division: sum >= min_rating * count
        query = query.where(
            Product.rating_count > 0, Product.rating_sum >= f.min_rating * Product.rating_count
        )
    if f.min_discount is not None:
        most = Product.mrp_paisa * (100 - f.min_discount)
        query = query.where(stats.c.total_stock > 0, stats.c.best_price * 100 <= most)
    if f.seller_id is not None or f.sizes:
        query = query.where(_offered(f))
    if f.brands:
        query = query.where(func.lower(Product.brand).in_([b.lower() for b in f.brands]))
    return query, relevance


def _average_rating() -> ColumnElement[float]:
    """NULL for a product nobody has rated."""
    rated: ColumnElement[int] = func.nullif(Product.rating_count, 0)
    return cast(ColumnElement[float], Product.rating_sum.cast(Float) / rated)


def _turn(filters: ProductFilters, *equal_in: SQLColumnExpression[Any]) -> ColumnElement[int]:
    """The categories take turns: 1 for the newest product of each, 2 for the second newest. One
    big delivery then doesn't fill a page. With `equal_in`, only products that are equal in it
    take turns. A list about one category goes by its subcategories."""
    category = Product.category_id if filters.category_ids is not None else _main_category()
    return func.row_number().over(
        partition_by=[category, *equal_in],
        order_by=[Product.created_at.desc(), Product.external_ref.desc(), Product.id],
    )


def _main_category() -> ColumnElement[uuid.UUID]:
    return func.coalesce(Category.parent_id, Category.id)


def list_products(
    session: Session,
    filters: ProductFilters,
    *,
    sort: ProductSort,
    offset: int,
    limit: int,
    at: datetime,
) -> list[ProductRow]:
    query, stats = _product_rows(at, filters.sizes)
    query, relevance = _filtered(query, stats, filters)
    query = query.join(Category, Category.id == Product.category_id)
    average = _average_rating()
    newest = (Product.created_at.desc(), Product.external_ref.desc())
    order = {
        ProductSort.NEWEST: (newest[0], _turn(filters, Product.created_at), newest[1]),
        ProductSort.VARIED: (_turn(filters), *newest),
        ProductSort.PRICE_ASC: (stats.c.best_price.asc().nulls_last(),),
        ProductSort.PRICE_DESC: (stats.c.best_price.desc().nulls_last(),),
        ProductSort.NAME: (Product.name_en.asc(),),
        ProductSort.RELEVANCE: (relevance.desc(), Product.name_en.asc()),
        ProductSort.RATING: (average.desc().nulls_last(), Product.rating_count.desc()),
        ProductSort.DISCOUNT: (
            (stats.c.best_price.cast(Float) / Product.mrp_paisa).asc().nulls_last(),
        ),
    }[sort]
    # Product.id last makes the order total, so offset pages never skip or repeat rows.
    query = query.order_by(*order, Product.id).offset(offset).limit(limit)
    return [ProductRow(*row) for row in session.execute(query).all()]


@dataclass(frozen=True)
class Kind:
    """One sort of thing to buy: products of a subcategory with one of these words in the
    English name ("lamp" finds "Lamps" too, but not "Clamp"). No words: the whole subcategory."""

    category: str
    words: tuple[str, ...] = ()


@dataclass(frozen=True)
class KindRow:
    kind: int  # position in the list asked for
    product_id: uuid.UUID
    offer_id: uuid.UUID
    name: str
    price_paisa: int  # what the card shows: the best offer with its delivery


def _is_kind(kind: Kind) -> ColumnElement[bool]:
    here = Category.slug == kind.category
    if not kind.words:
        return here
    starts = "|".join(re.escape(word) for word in kind.words)
    return and_(here, Product.name_en.regexp_match(rf"\m({starts})", flags="i"))


def best_of_kinds(
    session: Session, kinds: Sequence[Kind], *, per_kind: int, at: datetime
) -> list[KindRow]:
    """The best-rated products of each kind that can be bought now, best first, each with the
    offer whose price its card shows (the cheapest one with stock). A product that fits two
    kinds belongs to the first."""
    kind = case(*[(_is_kind(kind), n) for n, kind in enumerate(kinds)])
    sale = _sale_prices(at)
    cheapest = (
        select(
            kind.label("kind"),
            Product.id.label("product_id"),
            Offer.id.label("offer_id"),
            Product.name_en.label("name"),
            _landed_price(sale).label("price"),
            _average_rating().label("average"),
            Product.rating_count,
        )
        .join(Category, Category.id == Product.category_id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
        .outerjoin(sale, sale.c.offer_id == Offer.id)
        .where(
            Category.slug.in_({kind.category for kind in kinds}),
            kind.is_not(None),
            Product.deleted_at.is_(None),
            Offer.is_active.is_(True),
            Offer.stock > 0,
        )
        .ext(distinct_on(Product.id))
        .order_by(Product.id, _landed_price(sale), Offer.id)
        .subquery()
    )
    c = cheapest.c
    place = func.row_number().over(
        partition_by=c.kind,
        order_by=(c.average.desc().nulls_last(), c.rating_count.desc(), c.product_id),
    )
    ranked = select(
        c.kind, c.product_id, c.offer_id, c.name, c.price, place.label("place")
    ).subquery()
    rows = session.execute(
        select(ranked.c.kind, ranked.c.product_id, ranked.c.offer_id, ranked.c.name, ranked.c.price)
        .where(ranked.c.place <= per_kind)
        .order_by(ranked.c.kind, ranked.c.place)
    ).all()
    return [KindRow(*row) for row in rows]


def brand_counts(
    session: Session, filters: ProductFilters, *, limit: int, at: datetime
) -> list[tuple[str, int]]:
    """Brands among the products matching every filter but the brand one, most first."""
    stats = _offer_stats(at, filters.sizes).subquery()
    query = cast(
        Select[Any],
        select(Product.brand, func.count())
        .outerjoin(stats, stats.c.product_id == Product.id)
        .where(Product.deleted_at.is_(None), Product.brand.is_not(None), Product.brand != ""),
    )
    query, _ = _filtered(query, stats, replace(filters, brands=()))
    query = query.group_by(Product.brand).order_by(func.count().desc(), Product.brand).limit(limit)
    rows: Sequence[Any] = session.execute(query).all()
    return [(str(row[0]), int(row[1])) for row in rows]


def categories_with_results(
    session: Session, filters: ProductFilters, *, at: datetime
) -> list[str]:
    """Slugs of the categories, and of their parents, that have products matching every filter but
    the category one."""
    parent = aliased(Category)
    stats = _offer_stats(at, filters.sizes).subquery()
    query = cast(
        Select[Any],
        select(Category.slug, parent.slug)
        .distinct()
        .select_from(Product)
        .join(Category, Category.id == Product.category_id)
        .outerjoin(parent, parent.id == Category.parent_id)
        .outerjoin(stats, stats.c.product_id == Product.id)
        .where(Product.deleted_at.is_(None)),
    )
    query, _ = _filtered(query, stats, replace(filters, category_ids=None))
    return sorted({slug for row in session.execute(query).all() for slug in row if slug})


def sizes_in_stock(
    session: Session, filters: ProductFilters, *, at: datetime
) -> list[tuple[str, str]]:
    """(size, category slug) of what is in stock among the products matching every filter but the
    size one."""
    stats = _offer_stats(at).subquery()
    query = cast(
        Select[Any],
        select(_size(), Category.slug)
        .distinct()
        .select_from(Product)
        .join(Category, Category.id == Product.category_id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
        .outerjoin(stats, stats.c.product_id == Product.id)
        .where(
            Product.deleted_at.is_(None),
            _size().is_not(None),
            Offer.is_active.is_(True),
            Offer.stock > 0,
        ),
    )
    if filters.seller_id is not None:
        query = query.where(Offer.seller_id == filters.seller_id)
    query, _ = _filtered(query, stats, replace(filters, sizes=()))
    return [(str(size), str(slug)) for size, slug in session.execute(query).all()]


def set_rating(
    session: Session, product_id: uuid.UUID, *, count: int, total: int, fits: dict[str, int]
) -> None:
    session.execute(
        update(Product)
        .where(Product.id == product_id)
        .values(rating_count=count, rating_sum=total, fit_counts=fits)
        .execution_options(synchronize_session="fetch")
    )


def get_product_by_slug(session: Session, slug: str) -> Product | None:
    return session.scalar(select(Product).where(Product.slug == slug, Product.deleted_at.is_(None)))


def get_product_by_ref(session: Session, external_ref: str) -> Product | None:
    return session.scalar(select(Product).where(Product.external_ref == external_ref))


def get_variant_by_sku(session: Session, sku: str) -> ProductVariant | None:
    return session.scalar(select(ProductVariant).where(ProductVariant.sku == sku))


def get_offer(session: Session, variant_id: uuid.UUID, seller_id: uuid.UUID) -> Offer | None:
    return session.scalar(
        select(Offer).where(Offer.variant_id == variant_id, Offer.seller_id == seller_id)
    )


def cheapest_in_stock_offer(session: Session, variant_id: uuid.UUID) -> Offer | None:
    """The cheapest active, in-stock offer for a variant (price plus delivery fee)."""
    return session.scalar(
        select(Offer)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(
            Offer.variant_id == variant_id,
            Offer.is_active.is_(True),
            Offer.stock > 0,
            Product.deleted_at.is_(None),
        )
        .order_by(Offer.price_paisa + Offer.delivery_fee_paisa, Offer.id)
        .limit(1)
    )


def offers_without_choice(session: Session, slugs: Sequence[str]) -> list[uuid.UUID]:
    """Offers in stock of the live products among `slugs` that come in no sizes or colours."""
    other = aliased(ProductVariant)
    has_choice = exists().where(other.product_id == Product.id, other.attributes != {})
    return list(
        session.scalars(
            select(Offer.id)
            .join(ProductVariant, ProductVariant.id == Offer.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(
                Product.slug.in_(slugs),
                Product.deleted_at.is_(None),
                Offer.is_active.is_(True),
                Offer.stock > 0,
                ~has_choice,
            )
        )
    )


def get_offers_with_products(session: Session, offer_ids: Sequence[uuid.UUID]) -> Sequence[Offer]:
    if not offer_ids:
        return []
    return (
        session.scalars(
            select(Offer)
            .where(Offer.id.in_(offer_ids))
            .options(joinedload(Offer.variant).joinedload(ProductVariant.product))
        )
        .unique()
        .all()
    )


class PastPrice(NamedTuple):
    offer_id: uuid.UUID
    recorded_at: datetime
    price_paisa: int


def price_history_since(
    session: Session, offer_ids: list[uuid.UUID], since: datetime
) -> list[PastPrice]:
    """Every price row recorded after `since`, plus the last row before it for each offer
    (the price that was in force when the window opened)."""
    if not offer_ids:
        return []
    # One array instead of a parameter for every offer: the deals ask for a thousand and more.
    asked_for = PriceHistory.offer_id == any_(literal(offer_ids, ARRAY(Uuid)))
    last_before = (
        select(PriceHistory.offer_id, func.max(PriceHistory.recorded_at).label("at"))
        .where(asked_for, PriceHistory.recorded_at <= since)
        .group_by(PriceHistory.offer_id)
        .subquery()
    )
    query = (
        select(PriceHistory.offer_id, PriceHistory.recorded_at, PriceHistory.price_paisa)
        .outerjoin(
            last_before,
            and_(
                last_before.c.offer_id == PriceHistory.offer_id,
                last_before.c.at == PriceHistory.recorded_at,
            ),
        )
        .where(
            asked_for,
            or_(PriceHistory.recorded_at > since, last_before.c.at.is_not(None)),
        )
        .order_by(PriceHistory.recorded_at)
    )
    return [PastPrice(*row) for row in session.execute(query)]


def price_history_of(session: Session, offer_id: uuid.UUID) -> Sequence[PriceHistory]:
    return session.scalars(
        select(PriceHistory)
        .where(PriceHistory.offer_id == offer_id)
        .order_by(PriceHistory.recorded_at)
    ).all()


def delete_variant(session: Session, variant_id: uuid.UUID) -> None:
    """Delete a variant with its offers and their price history. Raises IntegrityError when
    something else (an order, a cart, a sale) points at one of the offers."""
    offers = select(Offer.id).where(Offer.variant_id == variant_id)
    session.execute(delete(PriceHistory).where(PriceHistory.offer_id.in_(offers)))
    session.execute(delete(Offer).where(Offer.variant_id == variant_id))
    session.execute(delete(ProductVariant).where(ProductVariant.id == variant_id))


def empty_variant(session: Session, variant_id: uuid.UUID) -> None:
    """Take every offer of a variant off sale, with nothing left to sell."""
    session.execute(
        update(Offer).where(Offer.variant_id == variant_id).values(is_active=False, stock=0)
    )


def in_the_shop() -> ColumnElement[bool]:
    """The product is not deleted, and the variant was not replaced by the product's sizes. (One
    that was stays for the orders that point at it; its seller has a listing per size: ADR 0040.)"""
    sized = aliased(ProductVariant)
    replaced = and_(
        ProductVariant.attributes == {},
        exists().where(sized.product_id == ProductVariant.product_id, sized.attributes != {}),
    )
    return and_(Product.deleted_at.is_(None), ~replaced)


def add(session: Session, obj: object) -> None:
    session.add(obj)
    session.flush()


def lock_offers(session: Session, offer_ids: Sequence[uuid.UUID]) -> Sequence[Offer]:
    """Lock offer rows in id order (a fixed order avoids deadlocks between two checkouts)."""
    if not offer_ids:
        return []
    return session.scalars(
        for_update(select(Offer).where(Offer.id.in_(offer_ids)).order_by(Offer.id))
    ).all()


def active_offers(session: Session) -> list[tuple[uuid.UUID, uuid.UUID, str, int, datetime]]:
    """(offer, seller, product slug, stock, listed at) of every offer on sale."""
    rows = session.execute(
        select(Offer.id, Offer.seller_id, Product.slug, Offer.stock, Offer.created_at)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Offer.is_active.is_(True))
        .order_by(Offer.seller_id, Offer.id)
    ).all()
    return [(o, s, slug, int(stock), at) for o, s, slug, stock, at in rows]


def lock_product(session: Session, product_id: uuid.UUID) -> None:
    session.execute(for_update(select(Product.id).where(Product.id == product_id)))


def variants_by_skus(session: Session, skus: Sequence[str]) -> Sequence[ProductVariant]:
    """Those that are for sale or can be. A SKU that sizes replaced is not among them."""
    if not skus:
        return []
    return session.scalars(
        select(ProductVariant)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(ProductVariant.sku.in_(skus), in_the_shop())
        .options(joinedload(ProductVariant.product))
    ).all()


def sku_exists(session: Session, sku: str) -> bool:
    """Any variant with this SKU, deleted product or not (the column is unique)."""
    return session.scalar(select(ProductVariant.id).where(ProductVariant.sku == sku)) is not None


def existing_skus(session: Session, skus: Sequence[str]) -> set[str]:
    """Which of these SKUs any variant uses, deleted product or not (the column is unique)."""
    if not skus:
        return set()
    return set(session.scalars(select(ProductVariant.sku).where(ProductVariant.sku.in_(skus))))


def slug_exists(session: Session, slug: str) -> bool:
    return session.scalar(select(Product.id).where(Product.slug == slug)) is not None


def category_slugs(session: Session) -> set[str]:
    return set(session.scalars(select(Category.slug)).all())


def products_by_ids(
    session: Session, product_ids: Sequence[uuid.UUID], at: datetime
) -> list[ProductRow]:
    if not product_ids:
        return []
    query, _ = _product_rows(at)
    rows = session.execute(query.where(Product.id.in_(list(product_ids)))).all()
    return [ProductRow(*row) for row in rows]


def lowest_landed_at(
    session: Session, product_ids: Sequence[uuid.UUID], moment: datetime
) -> dict[uuid.UUID, int]:
    """Per product, the lowest landed price its offers had at `moment` (from price history;
    today's delivery fee is used, history records the item price only)."""
    if not product_ids:
        return {}
    in_force = (
        select(
            PriceHistory.offer_id,
            PriceHistory.price_paisa,
            func.row_number()
            .over(partition_by=PriceHistory.offer_id, order_by=PriceHistory.recorded_at.desc())
            .label("n"),
        )
        .where(PriceHistory.recorded_at <= moment)
        .subquery()
    )
    rows = session.execute(
        select(
            ProductVariant.product_id,
            func.min(in_force.c.price_paisa + Offer.delivery_fee_paisa),
        )
        .join(Offer, Offer.variant_id == ProductVariant.id)
        .join(in_force, in_force.c.offer_id == Offer.id)
        .where(in_force.c.n == 1, ProductVariant.product_id.in_(list(product_ids)))
        .group_by(ProductVariant.product_id)
    ).all()
    return {product_id: int(price) for product_id, price in rows}


def sitemap_products(session: Session) -> list[tuple[str, datetime]]:
    """Live products with at least one listing on sale (hidden listings do not count)."""
    listed = (
        select(Offer.id)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .where(ProductVariant.product_id == Product.id, Offer.is_active.is_(True))
        .exists()
    )
    rows = session.execute(
        select(Product.slug, Product.updated_at)
        .where(Product.deleted_at.is_(None), listed)
        .order_by(Product.slug)
    ).all()
    return [(slug, updated) for slug, updated in rows]


class DealCandidate(NamedTuple):
    offer_id: uuid.UUID
    variant_id: uuid.UUID
    product_id: uuid.UUID
    seller_id: uuid.UUID
    price_paisa: int
    delivery_fee_paisa: int


def deal_candidates(
    session: Session,
    *,
    since: datetime,
    at: datetime,
    least_drop: int,
    category_ids: Sequence[uuid.UUID] | None = None,
) -> list[DealCandidate]:
    """Every offer in stock that can cost `least_drop` percent less than usual (N8): its price
    changed after `since` and was that much higher once, or it is in a sale at `at`. Optionally
    in these categories (N10)."""
    past = PriceHistory.offer_id == Offer.id
    changed = exists().where(past, PriceHistory.recorded_at > since)
    dearer_once = exists().where(
        past, PriceHistory.price_paisa * (100 - least_drop) >= Offer.price_paisa * 100
    )
    on_sale = Offer.id.in_(select(_sale_prices(at).c.offer_id))
    query = (
        select(
            Offer.id,
            Offer.variant_id,
            Product.id,
            Offer.seller_id,
            Offer.price_paisa,
            Offer.delivery_fee_paisa,
        )
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(
            Offer.is_active.is_(True),
            Offer.stock > 0,
            Product.deleted_at.is_(None),
            or_(and_(changed, dearer_once), on_sale),
        )
    )
    if category_ids is not None:
        query = query.where(Product.category_id.in_(category_ids))
    return [DealCandidate(*row) for row in session.execute(query).all()]


def cheapest_landed(
    session: Session, variant_ids: Collection[uuid.UUID], at: datetime
) -> dict[uuid.UUID, int]:
    """What a buyer pays at least for one unit of each variant at `at`, delivery included."""
    sale = _sale_prices(at)
    rows = session.execute(
        select(Offer.variant_id, func.min(_landed_price(sale)))
        .outerjoin(sale, sale.c.offer_id == Offer.id)
        .where(Offer.variant_id.in_(variant_ids), Offer.is_active.is_(True), Offer.stock > 0)
        .group_by(Offer.variant_id)
    ).all()
    return {variant_id: int(paisa) for variant_id, paisa in rows}


# --- Festival sales (N9, ADR 0034) -------------------------------------------------------------


def _sale_running(at: datetime) -> ColumnElement[bool]:
    return and_(
        SaleEvent.starts_at <= at,
        SaleEvent.ends_at > at,
        or_(SaleEvent.ended_at.is_(None), SaleEvent.ended_at > at),
    )


def running_sale_offers(
    session: Session, offer_ids: Sequence[uuid.UUID], at: datetime, *, lock: bool = False
) -> Sequence[tuple[SaleOffer, SaleEvent]]:
    """Sale offers on these offers whose event runs at `at`, with units left. With lock, the
    rows are locked in id order (checkout claims units under this lock)."""
    if not offer_ids:
        return []
    query = (
        select(SaleOffer, SaleEvent)
        .join(SaleEvent, SaleEvent.id == SaleOffer.event_id)
        .where(
            SaleOffer.offer_id.in_(offer_ids),
            SaleOffer.units_sold < SaleOffer.unit_cap,
            _sale_running(at),
        )
        .order_by(SaleOffer.id)
    )
    if lock:
        query = for_update(query, of=SaleOffer)
    return [(so, ev) for so, ev in session.execute(query).all()]


def sale_event(session: Session, event_id: uuid.UUID) -> SaleEvent | None:
    return session.get(SaleEvent, event_id)


def sale_event_by_slug(session: Session, slug: str) -> SaleEvent | None:
    return session.scalar(select(SaleEvent).where(SaleEvent.slug == slug))


def sale_slug_exists(session: Session, slug: str) -> bool:
    return session.scalar(select(func.count()).where(SaleEvent.slug == slug)) != 0


def open_sale_events(session: Session, at: datetime, limit: int = 20) -> Sequence[SaleEvent]:
    """Events not over at `at` (running or upcoming), soonest first."""
    return session.scalars(
        select(SaleEvent)
        .where(SaleEvent.ends_at > at, or_(SaleEvent.ended_at.is_(None), SaleEvent.ended_at > at))
        .order_by(SaleEvent.starts_at, SaleEvent.id)
        .limit(limit)
    ).all()


def recent_sale_events(session: Session, limit: int = 50) -> Sequence[SaleEvent]:
    return session.scalars(
        select(SaleEvent).order_by(SaleEvent.starts_at.desc(), SaleEvent.id).limit(limit)
    ).all()


def sale_counts(session: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    """Count enrolled offers, including those which have since sold out."""
    rows = session.execute(
        select(SaleOffer.event_id, func.count(), func.count(Offer.seller_id.distinct()))
        .join(Offer, Offer.id == SaleOffer.offer_id)
        .where(SaleOffer.event_id.in_(ids))
        .group_by(SaleOffer.event_id)
    )
    return {event_id: (offers, sellers) for event_id, offers, sellers in rows}


def available_sale_offer_counts(session: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Per event, how many items its public page lists: `sale_offers_of` plus the page's own
    rules (still below the regular price, units left under the cap), with the sizes of one
    seller's product counted once. Events with none are missing from the result."""
    if not ids:
        return {}
    rows = session.execute(
        select(
            SaleOffer.event_id,
            func.count(tuple_(ProductVariant.product_id, Offer.seller_id).distinct()),
        )
        .join(Offer, Offer.id == SaleOffer.offer_id)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(
            SaleOffer.event_id.in_(ids),
            Offer.is_active.is_(True),
            Offer.stock > 0,
            Product.deleted_at.is_(None),
            SaleOffer.sale_price_paisa < Offer.price_paisa,
            SaleOffer.units_sold < SaleOffer.unit_cap,
        )
        .group_by(SaleOffer.event_id)
    )
    return {event_id: count for event_id, count in rows}


def sale_offers_of(session: Session, event_id: uuid.UUID) -> Sequence[tuple[SaleOffer, Offer]]:
    """An event's sale offers on active, in-stock offers of products not withdrawn."""
    rows = session.execute(
        select(SaleOffer, Offer)
        .join(Offer, Offer.id == SaleOffer.offer_id)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(
            SaleOffer.event_id == event_id,
            Offer.is_active.is_(True),
            Offer.stock > 0,
            Product.deleted_at.is_(None),
        )
        .options(joinedload(Offer.variant).joinedload(ProductVariant.product))
    ).all()
    return [(so, o) for so, o in rows]


def seller_sale_offers(
    session: Session, seller_id: uuid.UUID, event_ids: Sequence[uuid.UUID]
) -> Sequence[tuple[SaleOffer, Offer]]:
    if not event_ids:
        return []
    rows = session.execute(
        select(SaleOffer, Offer)
        .join(Offer, Offer.id == SaleOffer.offer_id)
        .where(Offer.seller_id == seller_id, SaleOffer.event_id.in_(event_ids))
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .options(joinedload(Offer.variant).joinedload(ProductVariant.product))
        .order_by(SaleOffer.created_at, ProductVariant.position)
    ).all()
    return [(so, o) for so, o in rows]


def offers_in_sale(
    session: Session, event_id: uuid.UUID, offer_ids: Sequence[uuid.UUID]
) -> set[uuid.UUID]:
    """Which of these offers are in the sale."""
    return set(
        session.scalars(
            select(SaleOffer.offer_id).where(
                SaleOffer.event_id == event_id, SaleOffer.offer_id.in_(offer_ids)
            )
        )
    )
