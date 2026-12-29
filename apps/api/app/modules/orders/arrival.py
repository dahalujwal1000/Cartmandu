"""The days a parcel is expected on once it leaves too late for the promised ones (ADR 0041).

The last day to send an order can be the last day it was promised for. The promise itself is never
changed: the shop's record is measured by it (ADR 0043)."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from app.modules.checkout.locations import ZONE_RULES, Zone, estimated_zone
from app.modules.escrow import deadlines
from app.modules.escrow.service import Order, OrderStatus
from app.modules.orders.schemas import ExpectedDays

# Nearby the road takes no extra day, but what is sent in the evening arrives the day after.
LEAST_DAYS_ON_THE_ROAD = 1


@dataclass(frozen=True)
class Promise:
    placed: date
    earliest: date
    latest: date
    zone: Zone


def days_if_it_leaves(promise: Promise, leaves: date) -> tuple[date, date] | None:
    """The first and last day it can then arrive on, or None if the promise still holds."""
    road = ZONE_RULES[promise.zone]
    latest = leaves + timedelta(days=max(road.extra_days_max, LEAST_DAYS_ON_THE_ROAD))
    if leaves == promise.placed or latest <= promise.latest:
        return None
    return max(promise.earliest, leaves + timedelta(days=road.extra_days_min)), latest


def expected_now(order: Order, now: datetime) -> ExpectedDays | None:
    """For a parcel on the road from the day it left, for one that still waits as if it left today.
    Once these days have passed as well, nobody knows."""
    today = deadlines.day_of(now)
    leaves = today if order.status in deadlines.WITH_SELLER else _left(order)
    if leaves is None:
        return None
    days = days_if_it_leaves(_promise(order), leaves)
    if days is None or days[1] < today:
        return None
    return ExpectedDays(earliest_date=days[0], latest_date=days[1])


def _left(order: Order) -> date | None:
    if order.status is not OrderStatus.SHIPPED:
        return None
    sent = [e.created_at for e in order.events if e.to_status is OrderStatus.SHIPPED]
    return deadlines.day_of(max(sent)) if sent else None


def _promise(order: Order) -> Promise:
    address = order.checkout.address_snapshot
    goes_to = address.get("pickup_point") or address
    return Promise(
        placed=deadlines.day_of(order.created_at),
        earliest=order.earliest_date,
        latest=order.latest_date,
        zone=estimated_zone(order.ships_from_district, str(goes_to["district"])),
    )
