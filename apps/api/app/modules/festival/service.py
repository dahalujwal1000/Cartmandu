"""The shop's festival look and shelf (ADR 0038)."""

import uuid
from datetime import UTC, date, datetime, timedelta
from itertools import islice, zip_longest
from typing import cast

from sqlalchemy.orm import Session

from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import Festival
from app.modules.checkout import service as checkout_service
from app.modules.festival import repository
from app.modules.festival.models import LOOK_ID
from app.modules.festival.schemas import FestivalPick, FestivalPicks, ShopLook
from app.modules.festival.shelves import SHELVES

LOOK_ENTITY_ID = LOOK_ID  # what the audit log points at
DEFAULT_DISTRICT = "Kathmandu"  # until a shopper says where to deliver
MAX_PICKS = 12
# Some of a kind may be too slow to arrive in time, so more are read than are shown.
CANDIDATES_PER_KIND = 20


def current_look(session: Session) -> ShopLook:
    """The admin's choice. Until there is one, the shop follows the calendar."""
    return cast(ShopLook, repository.look(session) or "calendar")


def set_look(session: Session, look: ShopLook, admin_id: uuid.UUID) -> None:
    """Committed by the caller (admin service, audited)."""
    repository.save_look(session, look, admin_id)


def picks(
    session: Session, festival: Festival, *, by: date | None, district: str | None, limit: int
) -> FestivalPicks:
    """What to buy for a festival, one of each kind in turn. With `by`, only what can still be
    in the shopper's district on that day, each with its own last day to order."""
    kinds = catalog_service.best_of_kinds(session, SHELVES[festival], per_kind=CANDIDATES_PER_KIND)
    # The same estimate as the product page, so the two never promise different days.
    delivery = checkout_service.estimate_offers(
        session, district or DEFAULT_DISTRICT, [row.offer_id for kind in kinds for row in kind]
    )
    latest_day = {e.offer_id: e.days_max for e in delivery.estimates}
    if by is not None:
        today = datetime.now(UTC).astimezone(catalog_service.KATHMANDU).date()
        days_left = (by - today).days
        kinds = [[row for row in kind if latest_day[row.offer_id] <= days_left] for kind in kinds]
    in_turn = (row for round_ in zip_longest(*kinds) for row in round_ if row is not None)
    chosen = list(islice(in_turn, limit))
    products = catalog_service.summaries_by_ids(session, [row.product_id for row in chosen])
    return FestivalPicks(
        district=delivery.district,
        items=[
            FestivalPick(
                product=products[row.product_id],
                offer_id=row.offer_id,
                order_by=None if by is None else by - timedelta(days=latest_day[row.offer_id]),
            )
            for row in chosen
            if row.product_id in products
        ],
    )
