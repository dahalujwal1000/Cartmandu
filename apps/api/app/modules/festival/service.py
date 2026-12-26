"""The shop's festival look and shelf (ADR 0038)."""

import uuid
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from itertools import islice, zip_longest
from typing import cast

from sqlalchemy.orm import Session

from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import Festival
from app.modules.checkout import service as checkout_service
from app.modules.festival import repository
from app.modules.festival.models import LOOK_ID
from app.modules.festival.schemas import (
    FestivalGift,
    FestivalGifts,
    FestivalPick,
    FestivalPicks,
    ShopLook,
)
from app.modules.festival.shelves import PEOPLE, SHELVES, Person, gift_kinds, suits

LOOK_ENTITY_ID = LOOK_ID  # what the audit log points at
DEFAULT_DISTRICT = "Kathmandu"  # until a shopper says where to deliver
MAX_PICKS = 20
# Some of a kind may be too slow to arrive in time, so more are read than are shown.
CANDIDATES_PER_KIND = 20
# The gift page shows all of a kind, page by page; the limit keeps one request small.
GIFTS_PER_KIND = 60
MAX_GIFTS = 24
BUDGETS = (50_000, 100_000, 200_000)  # paisa: up to Rs. 500, 1,000 and 2,000


def current_look(session: Session) -> ShopLook:
    """The admin's choice. Until there is one, the shop follows the calendar."""
    return cast(ShopLook, repository.look(session) or "calendar")


def set_look(session: Session, look: ShopLook, admin_id: uuid.UUID) -> None:
    """Committed by the caller (admin service, audited)."""
    repository.save_look(session, look, admin_id)


def _today() -> date:
    return datetime.now(UTC).astimezone(catalog_service.KATHMANDU).date()


def _in_turn[Row](kinds: list[list[Row]]) -> Iterator[Row]:
    """One of each kind in turn, so the first cards show the most different ideas."""
    return (row for round_ in zip_longest(*kinds) for row in round_ if row is not None)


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
        days_left = (by - _today()).days
        kinds = [[row for row in kind if latest_day[row.offer_id] <= days_left] for kind in kinds]
    chosen = list(islice(_in_turn(kinds), limit))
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


def gifts(
    session: Session,
    festival: Festival,
    *,
    by: date | None,
    district: str | None,
    who: Person | None,
    max_price: int | None,
    offset: int,
    limit: int,
) -> FestivalGifts:
    """The gift page (ADR 0048): the festival's own things first, then gifts for any time, for
    one person and one budget. With `by`, only what can still be in the district on that day.

    Which people and budgets have a gift is counted on the same list, so a filter that is offered
    never leads to an empty page."""
    kinds = gift_kinds(festival)
    rows = catalog_service.best_of_kinds(session, kinds, per_kind=GIFTS_PER_KIND)
    delivery = checkout_service.estimate_offers(
        session, district or DEFAULT_DISTRICT, [row.offer_id for kind in rows for row in kind]
    )
    latest_day = {e.offer_id: e.days_max for e in delivery.estimates}
    today = _today()
    if by is not None:
        days_left = (by - today).days
        rows = [[row for row in kind if latest_day[row.offer_id] <= days_left] for kind in rows]
    people = {row.product_id: suits(kinds[row.kind], row.name) for kind in rows for row in kind}

    def matches(row: catalog_service.KindRow, who: Person | None, max_price: int | None) -> bool:
        return (who is None or who in people[row.product_id]) and (
            max_price is None or row.price_paisa <= max_price
        )

    everything = [row for kind in rows for row in kind]
    found = list(_in_turn([[row for row in kind if matches(row, who, max_price)] for kind in rows]))
    page = found[offset : offset + limit]
    products = catalog_service.summaries_by_ids(session, [row.product_id for row in page])
    return FestivalGifts(
        district=delivery.district,
        items=[
            FestivalGift(
                product=products[row.product_id],
                offer_id=row.offer_id,
                order_by=None if by is None else by - timedelta(days=latest_day[row.offer_id]),
                arrives=today + timedelta(days=latest_day[row.offer_id]),
            )
            for row in page
            if row.product_id in products
        ],
        total=len(found),
        people=[p for p in PEOPLE if any(matches(row, p, max_price) for row in everything)],
        budgets=[b for b in BUDGETS if any(matches(row, who, b) for row in everything)],
    )
