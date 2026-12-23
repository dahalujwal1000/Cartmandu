"""What a seller may correct in a product after adding it. A listing's price and stock are in
service.py; these are the facts that every seller of the product shares."""

import uuid
from typing import TypedDict

from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, PermissionDeniedError
from app.modules.catalog import seller_repository, service
from app.modules.catalog.models import Product
from app.modules.catalog.service import ListingInfo, OfferNotFoundError


class DetailsNotYoursError(PermissionDeniedError):
    code = "details_not_yours"
    title = "Only the seller who added this product can change its details"


class NameIsFixedError(ConflictError):
    code = "name_is_fixed"
    title = "Buyers have reviewed this product under its name, so the name stays"


class MrpBelowPriceError(DomainError):
    code = "mrp_below_price"
    title = "The MRP cannot be lower than a price this product is sold at"


class Details(TypedDict, total=False):
    """Only what the seller sent. None empties a field."""

    name_en: str
    name_ne: str | None
    brand: str | None
    description: str | None
    mrp_paisa: int | None


def change_details(
    session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID, details: Details
) -> ListingInfo:
    """Correct the product behind one of the seller's listings. Its address stays the same, and
    orders keep the name they were placed under."""
    offer = seller_repository.lock_seller_offer(session, seller_id, offer_id)
    if offer is None:
        raise OfferNotFoundError()
    product = offer.variant.product
    if product.created_by_seller_id != seller_id:
        raise DetailsNotYoursError()
    name = details.get("name_en", product.name_en)
    if name != product.name_en:
        if product.rating_count > 0:  # or good reviews could be moved to another product
            raise NameIsFixedError()
        product.images = [{**photo, "alt": name} for photo in product.images]
    _check_mrp(product, details.get("mrp_paisa"))
    for field, value in details.items():
        setattr(product, field, value)
    session.commit()
    return service.listing_info(offer)


def _check_mrp(product: Product, mrp_paisa: int | None) -> None:
    prices = [o.price_paisa for v in product.variants for o in v.offers if o.is_active]
    if mrp_paisa is not None and mrp_paisa != product.mrp_paisa and mrp_paisa < max(prices):
        raise MrpBelowPriceError()
