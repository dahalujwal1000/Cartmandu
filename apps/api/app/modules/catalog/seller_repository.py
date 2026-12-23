"""Database access for a seller's own listings. No business rules here."""

import uuid
from collections.abc import Collection, Sequence

from sqlalchemy import Select, func, or_, select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.db import for_update
from app.modules.catalog.listing_check import lacks_something
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.catalog.repository import in_the_shop
from app.modules.catalog.search_match import like_escape


def _seller_offers(seller_id: uuid.UUID, q: str | None, view: str, low_stock: int) -> Select[Offer]:
    query = (
        select(Offer)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Offer.seller_id == seller_id, in_the_shop())
    )
    if q:
        pattern = f"%{like_escape(q)}%"
        query = query.where(
            or_(
                Product.name_en.ilike(pattern, escape="\\"),
                func.coalesce(Product.name_ne, "").ilike(pattern, escape="\\"),
                func.coalesce(Product.brand, "").ilike(pattern, escape="\\"),
                ProductVariant.sku.ilike(pattern, escape="\\"),
            )
        )
    if view == "low_stock":
        query = query.where(Offer.is_active.is_(True), Offer.stock <= low_stock)
    elif view == "hidden":
        query = query.where(Offer.is_active.is_(False))
    elif view == "to_improve":
        query = query.where(Product.created_by_seller_id == seller_id, lacks_something())
    return query


def list_seller_offers(
    session: Session,
    seller_id: uuid.UUID,
    *,
    q: str | None,
    view: str,
    low_stock: int,
    limit: int,
    offset: int,
) -> tuple[Sequence[Offer], int]:
    """One page of a seller's offers, with their variant and product, and the total count."""
    base = _seller_offers(seller_id, q, view, low_stock)
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    order = (
        [Offer.stock, Product.name_en, ProductVariant.position, Offer.id]
        if view == "low_stock"
        else [Product.name_en, Product.id, ProductVariant.position, Offer.id]
    )
    rows = session.scalars(
        base.options(joinedload(Offer.variant).joinedload(ProductVariant.product))
        .order_by(*order)
        .limit(limit)
        .offset(offset)
    ).all()
    return rows, total


def seller_offer_counts(
    session: Session, seller_id: uuid.UUID, low_stock: int
) -> tuple[int, int, int, int]:
    """(all, low stock, hidden) for a seller's offers on products that are not deleted, and how
    many of the products they added could be better."""
    row = session.execute(
        select(
            func.count(),
            func.count().filter(Offer.is_active.is_(True), Offer.stock <= low_stock),
            func.count().filter(Offer.is_active.is_(False)),
            func.count(func.distinct(Product.id)).filter(
                Product.created_by_seller_id == seller_id, lacks_something()
            ),
        )
        .select_from(Offer)
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Offer.seller_id == seller_id, in_the_shop())
    ).one()
    return int(row[0]), int(row[1]), int(row[2]), int(row[3])


def products_named_like(
    session: Session, name: str, *, least: float, limit: int
) -> Sequence[uuid.UUID]:
    """The products whose English names are most like this one (pg_trgm, 1.0 is the same)."""
    alike = func.similarity(Product.name_en, name)
    return session.scalars(
        select(Product.id)
        .where(Product.deleted_at.is_(None), Product.name_en.bool_op("%")(name), alike >= least)
        .order_by(alike.desc(), Product.name_en)
        .limit(limit)
    ).all()


def products_sold_by(
    session: Session, seller_id: uuid.UUID, product_ids: Sequence[uuid.UUID]
) -> set[uuid.UUID]:
    """Those among them that the seller has a listing for, hidden or not."""
    return set(
        session.scalars(
            select(ProductVariant.product_id)
            .join(Offer, Offer.variant_id == ProductVariant.id)
            .where(Offer.seller_id == seller_id, ProductVariant.product_id.in_(product_ids))
        )
    )


def lock_seller_offer(session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID) -> Offer | None:
    """The seller's own offer, locked for update (checkout takes the same lock to reserve stock).
    None for one that the seller's lists leave out, such as one that sizes replaced."""
    return session.scalar(
        for_update(
            select(Offer)
            .join(ProductVariant, ProductVariant.id == Offer.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(Offer.id == offer_id, Offer.seller_id == seller_id, in_the_shop())
            .options(joinedload(Offer.variant).joinedload(ProductVariant.product)),
            of=Offer,
        )
    )


def lock_all_sizes(session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID) -> list[Offer]:
    """The seller's offers for every size of the product that this offer of theirs is for, from
    small to large. Locked in id order, as everywhere."""
    product = (
        select(ProductVariant.product_id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
        .where(Offer.id == offer_id, Offer.seller_id == seller_id)
    )
    offers = session.scalars(
        for_update(
            select(Offer)
            .join(ProductVariant, ProductVariant.id == Offer.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(
                Offer.seller_id == seller_id,
                Product.id == product.scalar_subquery(),
                in_the_shop(),
            )
            .options(joinedload(Offer.variant).joinedload(ProductVariant.product))
            .order_by(Offer.id),
            of=Offer,
        )
    ).all()
    return sorted(offers, key=lambda o: o.variant.position)


def seller_offers_for_variants(
    session: Session, seller_id: uuid.UUID, variant_ids: Sequence[uuid.UUID], *, lock: bool = False
) -> Sequence[Offer]:
    if not variant_ids:
        return []
    query = (
        select(Offer)
        .where(Offer.seller_id == seller_id, Offer.variant_id.in_(variant_ids))
        .order_by(Offer.id)
    )
    if lock:
        query = for_update(query)
    return session.scalars(query).all()


def own_products(
    session: Session, seller_id: uuid.UUID, names: Collection[str]
) -> Sequence[Product]:
    """The products this seller added under one of these names, in any case; the newest last."""
    if not names:
        return []
    return session.scalars(
        select(Product)
        .where(
            Product.created_by_seller_id == seller_id,
            Product.deleted_at.is_(None),
            func.lower(Product.name_en).in_({name.lower() for name in names}),
        )
        .options(selectinload(Product.variants))
        .order_by(Product.created_at, Product.id)
    ).all()


def offer_counts_by_seller(
    session: Session, seller_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, int]]:
    """(all, shown to buyers) offers per seller, on products that are not deleted."""
    if not seller_ids:
        return {}
    rows = session.execute(
        select(Offer.seller_id, func.count(), func.count().filter(Offer.is_active.is_(True)))
        .join(ProductVariant, ProductVariant.id == Offer.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Offer.seller_id.in_(seller_ids), in_the_shop())
        .group_by(Offer.seller_id)
    ).all()
    return {seller: (int(every), int(shown)) for seller, every, shown in rows}


def hide_seller_offers(session: Session, seller_id: uuid.UUID) -> int:
    """Hide every offer of a seller. Returns how many were shown before."""
    result = session.execute(
        update(Offer)
        .where(Offer.seller_id == seller_id, Offer.is_active.is_(True))
        .values(is_active=False)
        .execution_options(synchronize_session="fetch")
    )
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


def product_ids_sold_by(session: Session, seller_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        session.scalars(
            select(ProductVariant.product_id)
            .join(Offer, Offer.variant_id == ProductVariant.id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(
                Offer.seller_id == seller_id,
                Offer.is_active.is_(True),
                Product.deleted_at.is_(None),
            )
            .distinct()
        )
    )
