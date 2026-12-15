"""Public shop pages (M5): who the seller is and how they have done, without contact details."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.modules.escrow import service as escrow_service
from app.modules.reviews import service as reviews_service
from app.modules.shops.schemas import ShopRate, ShopResponse
from app.modules.users import service as users_service

MIN_ORDERS_FOR_RATES = 10


class ShopNotFoundError(NotFoundError):
    code = "shop_not_found"
    title = "Shop not found"


def _rate(part: int, whole: int) -> ShopRate | None:
    if whole < MIN_ORDERS_FOR_RATES:
        return None
    return ShopRate(value=round(part / whole, 3), out_of=whole)


def shop(session: Session, slug: str, *, now: datetime | None = None) -> ShopResponse:
    seller = users_service.seller_by_slug(session, slug)
    if seller is None:
        raise ShopNotFoundError()
    record = escrow_service.seller_track_record(
        session, seller.user_id, now=now or datetime.now(UTC)
    )
    count, average = reviews_service.seller_rating(session, seller.user_id)
    return ShopResponse(
        seller_id=seller.user_id,
        slug=seller.slug,
        name=seller.business_name,
        verified=seller.verified,
        member_since=users_service.joined_at(session, seller.user_id),
        ships_from_district=seller.ships_from_district,
        rating_average=average,
        rating_count=count,
        orders_completed=record.completed_total,
        cancellation_rate=_rate(record.seller_cancelled_90d, record.orders_90d),
        on_time_rate=_rate(record.on_time_90d, record.completed_90d),
    )
