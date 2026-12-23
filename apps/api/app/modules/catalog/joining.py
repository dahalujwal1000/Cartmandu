"""Selling a product that the shop already has: the seller's own offer beside the others. The name,
the photos and the sizes stay those of the seller who added it."""

import uuid
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError
from app.modules.catalog import repository, seller_repository, service
from app.modules.catalog.models import Product, ProductVariant
from app.modules.catalog.schemas import ProductSummary
from app.modules.catalog.service import ListingInfo, OfferChanges, SizeStock
from app.modules.catalog.sizes import clean_size

# How alike two names are, from 0 to 1. Measured on the catalogue: "Redmi Note 13" is 0.48 like
# "Xiaomi Redmi Note 13 (8GB/256GB)", "cotton t-shirt" 0.43 like the nearest T-shirt.
NEARLY_THE_SAME = 0.45
MOST_SIMILAR = 3


class AlreadySellingError(ConflictError):
    code = "already_selling"
    title = "You already sell this product"


class SizesNeededError(DomainError):
    code = "sizes_needed"
    title = "This product comes in sizes: say how many you have of each"


class UnknownSizeError(DomainError):
    code = "unknown_size"
    title = "This product does not come in that size"


def sell_too(
    session: Session,
    seller_id: uuid.UUID,
    slug: str,
    terms: OfferChanges,
    sizes: Sequence[SizeStock],
    *,
    now: datetime | None = None,
) -> list[ListingInfo]:
    """An offer on these terms. A product in sizes gets one for each size the seller has."""
    product = repository.get_product_by_slug(session, slug)
    if product is None:
        raise service.ProductNotFoundError()
    repository.lock_product(session, product.id)  # two taps can't list it twice
    wanted = _stock_of_each(product, sizes, terms.stock or 0)
    if any(repository.get_offer(session, variant.id, seller_id) for variant, _ in wanted):
        raise AlreadySellingError()
    moment = now or datetime.now(UTC)
    offers = [
        service.add_offer(session, seller_id, variant, replace(terms, stock=stock), moment)
        for variant, stock in wanted
    ]
    session.commit()
    return [service.listing_info(offer) for offer in offers]


def similar_products(
    session: Session, seller_id: uuid.UUID, name: str
) -> list[tuple[ProductSummary, bool]]:
    """What the shop may have already of a product that the seller is about to add, the most alike
    first, and whether they sell it themselves."""
    ids = seller_repository.products_named_like(
        session, name, least=NEARLY_THE_SAME, limit=MOST_SIMILAR
    )
    cards = service.summaries_by_ids(session, ids)
    own = seller_repository.products_sold_by(session, seller_id, ids)
    return [(cards[i], i in own) for i in ids if i in cards]


def _stock_of_each(
    product: Product, sizes: Sequence[SizeStock], stock: int
) -> list[tuple[ProductVariant, int]]:
    """What the seller has of each variant, in the order buyers see the sizes."""
    variants = service.choices(product)
    by_size = {str(v.attributes["size"]): v for v in variants if "size" in v.attributes}
    if not by_size and not sizes:
        return [(variants[0], stock)]
    if not sizes:
        raise SizesNeededError()
    found: dict[str, int] = {}
    for item in sizes:
        size = clean_size(item.size, product.category.slug)
        if size not in by_size:
            raise UnknownSizeError(f"This product does not come in {item.size}")
        if size in found:
            raise service.SizeTakenError(f"{size} is there twice")
        found[size] = item.stock
    return [(variant, found[size]) for size, variant in by_size.items() if size in found]
