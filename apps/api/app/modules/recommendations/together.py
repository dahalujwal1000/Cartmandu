"""What goes with a product, to add to the cart in one go (ADR 0045).

First what buyers really ordered together, then the catalogue's own list of what is used with it.
The recommender is not asked: it pairs a phone with other phones, which nobody buys together.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.modules.catalog import companions
from app.modules.catalog import service as catalog_service
from app.modules.escrow import service as escrow_service
from app.modules.recommendations.schemas import Companion, CompanionList, CompanionReason

SHOWN = 2
WINDOW = timedelta(days=180)
# Fewer buyers than this say more about themselves than about the products.
MIN_BUYERS = 3


def for_product(session: Session, slug: str, offer_id: uuid.UUID | None) -> CompanionList:
    listed = companions.listed(session, slug)
    since = datetime.now(UTC) - WINDOW
    bought = escrow_service.bought_with(session, slug, since, buyers=MIN_BUYERS)
    why: dict[str, CompanionReason] = dict.fromkeys(bought, "bought_together")
    for one in listed:
        why.setdefault(one, "goes_with")
    offers = companions.best_offers(session, list(why), offer_id)
    there = [one for one in why if one in offers][:SHOWN]
    cards = catalog_service.summaries_by_slugs(session, there)
    return CompanionList(
        items=[
            Companion(
                product=cards[one],
                reason=why[one],
                offer_id=offers[one].offer_id,
                seller_id=offers[one].seller_id,
                price_paisa=offers[one].unit_price(1),
                delivery_fee_paisa=offers[one].delivery_fee_paisa,
            )
            for one in there
            if one in cards
        ]
    )
