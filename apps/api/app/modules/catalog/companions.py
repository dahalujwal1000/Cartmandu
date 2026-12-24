"""What goes with a product: the catalogue's own list, and which offer to add (ADR 0045)."""

import uuid
from collections.abc import Sequence

from sqlalchemy.orm import Session

from app.modules.catalog import repository, service
from app.modules.catalog.service import OfferInfo


def listed(session: Session, slug: str) -> list[str]:
    """Slugs from the catalogue files, the best match first."""
    product = repository.get_product_by_slug(session, slug)
    if product is None:
        raise service.ProductNotFoundError()
    return [str(one) for one in product.attributes.get("goes_with", [])]


def best_offers(
    session: Session, slugs: Sequence[str], beside: uuid.UUID | None
) -> dict[str, OfferInfo]:
    """For each product in stock that comes in one kind, the offer that adds least to an order
    with the offer `beside`: things from one shop travel in one parcel, for the highest fee."""
    chosen = service.get_offer_infos(session, [beside]).get(beside) if beside else None

    def adds(offer: OfferInfo) -> tuple[int, str]:
        fee = offer.delivery_fee_paisa
        if chosen is not None and offer.seller_id == chosen.seller_id:
            fee = max(0, fee - chosen.delivery_fee_paisa)
        return offer.unit_price(1) + fee, str(offer.offer_id)

    best: dict[str, OfferInfo] = {}
    offers = repository.offers_without_choice(session, slugs)
    for offer in service.get_offer_infos(session, offers).values():
        now = best.get(offer.product_slug)
        if now is None or adds(offer) < adds(now):
            best[offer.product_slug] = offer
    return best
