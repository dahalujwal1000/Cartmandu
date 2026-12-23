"""How long a seller has to send an order (ADR 0041) and to deal with a return (ADR 0042), in
Kathmandu calendar days, and how long a buyer has to ask for one. No database."""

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


def is_over(last: date | None, moment: datetime) -> bool:
    """Never where there is no last day, as for orders from before this rule."""
    return last is not None and day_of(moment) > last


def still_to_send(order: Order) -> date | None:
    """The last day to send this order, as long as that is what everyone waits for."""
    return order.ship_by if order.status in WITH_SELLER else None


def return_window() -> timedelta:
    return timedelta(days=get_settings().return_window_days)


def return_window_ends(completed_at: datetime) -> datetime:
    """The last moment at which a return or dispute may be opened (T19, T20)."""
    return completed_at + return_window()


def answer_return_by(asked_at: datetime) -> date:
    """The shop's last day to say what happens with a return."""
    return day_of(asked_at) + timedelta(days=get_settings().return_answer_days)


def refund_return_by(accepted_at: datetime) -> date:
    """The last day to get an accepted return back and refund it."""
    return day_of(accepted_at) + timedelta(days=get_settings().return_collect_days)
