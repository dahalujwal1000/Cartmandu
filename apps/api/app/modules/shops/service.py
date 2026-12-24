"""Public shop pages (M5): who the seller is and how they have done, without contact details."""

import uuid
from collections.abc import Collection
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.modules.catalog.schemas import SellerRecord
from app.modules.escrow import outcomes
from app.modules.reviews import service as reviews_service
from app.modules.shops.schemas import ShopRecord, ShopResponse
from app.modules.users import service as users_service

RECORD_DAYS = 90
ORDERS_FOR_RECORD = 10  # fewer would make one bad day look like a pattern


class ShopNotFoundError(NotFoundError):
    code = "shop_not_found"
    title = "Shop not found"


def records(session: Session, seller_ids: Collection[uuid.UUID]) -> dict[uuid.UUID, ShopRecord]:
    """How the orders of these shops went, however few there are."""
    since = datetime.now(UTC) - timedelta(days=RECORD_DAYS)
    ended = outcomes.by_seller(
        session,
        seller_ids,
        since=since,
        poorly_rated=reviews_service.poorly_rated(session, seller_ids, since=since),
    )
    return {
        seller_id: ShopRecord(
            orders=sum(count.values()), **{o.value: count[o] for o in outcomes.Outcome}
        )
        for seller_id, count in ended.items()
    }


def public_records(
    session: Session, seller_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, SellerRecord]:
    """The short form that stands beside an offer, for shops with enough orders."""
    return {
        seller_id: SellerRecord(orders=r.orders, good=r.good)
        for seller_id, r in records(session, seller_ids).items()
        if r.orders >= ORDERS_FOR_RECORD
    }


def shop(session: Session, slug: str) -> ShopResponse:
    seller = users_service.seller_by_slug(session, slug)
    if seller is None:
        raise ShopNotFoundError()
    record = records(session, [seller.user_id])[seller.user_id]
    count, average = reviews_service.seller_rating(session, seller.user_id)
    return ShopResponse(
        seller_id=seller.user_id,
        slug=seller.slug,
        name=seller.business_name,
        verified=seller.verified,
        # A number that nobody checked would look like one that was.
        pan_vat_number=seller.pan_vat_number if seller.verified else None,
        vat_registered=seller.verified and seller.vat_registered,
        member_since=users_service.joined_at(session, seller.user_id),
        ships_from_district=seller.ships_from_district,
        rating_average=average,
        rating_count=count,
        orders_completed=outcomes.delivered_total(session, seller.user_id),
        record=record if record.orders >= ORDERS_FOR_RECORD else None,
        record_from=ORDERS_FOR_RECORD,
    )
