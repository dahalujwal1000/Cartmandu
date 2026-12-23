"""How long a seller has to send an order (ADR 0041), in Kathmandu calendar days, and how long a
buyer has to ask for a return. No database."""

from datetime import date, datetime, timedelta

from app.core.config import get_settings
from app.modules.catalog.service import KATHMANDU
from app.modules.escrow.models import Order, OrderStatus

# The parcel is with the seller, and nothing happens until they send it (again).
WITH_SELLER = frozenset(
    {OrderStatus.PAID_HELD, OrderStatus.COD_PENDING, OrderStatus.FAILED_DELIVERY}
)


def day_of(moment: datetime) -> date:
    return moment.astimezone(KATHMANDU).date()


def last_day(placed: datetime, promised_days: int) -> date:
    """The days the seller promises on their own listing. The extra days that a far district
    takes on the road are not theirs, and even a same-day promise leaves some days to pack."""
    return day_of(placed) + timedelta(days=max(promised_days, get_settings().ship_min_days))


def after_failed_delivery(moment: datetime) -> date:
    return day_of(moment) + timedelta(days=get_settings().reship_days)


def is_over(ship_by: date | None, moment: datetime) -> bool:
    """Never for an order from before this rule, which has no last day."""
    return ship_by is not None and day_of(moment) > ship_by


def still_to_send(order: Order) -> date | None:
    """The last day to send this order, as long as that is what everyone waits for."""
    return order.ship_by if order.status in WITH_SELLER else None


def return_window() -> timedelta:
    return timedelta(days=get_settings().return_window_days)


def return_window_ends(completed_at: datetime) -> datetime:
    """The last moment at which a return or dispute may be opened (T19, T20)."""
    return completed_at + return_window()
