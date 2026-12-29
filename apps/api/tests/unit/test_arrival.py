"""When a parcel comes after all, if it leaves too late for the days that were promised."""

from datetime import date, timedelta

import pytest

from app.modules.checkout.locations import Zone
from app.modules.orders.arrival import Promise, days_if_it_leaves

PLACED = date(2026, 12, 29)


def day(n: int) -> date:
    return PLACED + timedelta(days=n)


def promise(earliest: int, latest: int, zone: Zone = Zone.LOCAL) -> Promise:
    return Promise(placed=PLACED, earliest=day(earliest), latest=day(latest), zone=zone)


@pytest.mark.parametrize(
    ("promised", "leaves"),
    [
        (promise(2, 3), 1),
        (promise(2, 3), 2),  # it has the next day to arrive
        (promise(0, 0), 0),  # a same-day promise, sent on that day
        (promise(3, 4, Zone.CITY), 3),  # the last day to send, and one day on the road
        (promise(6, 9, Zone.REMOTE), 3),
    ],
)
def test_the_promise_stands_as_long_as_it_can_be_kept(promised: Promise, leaves: int) -> None:
    assert days_if_it_leaves(promised, day(leaves)) is None


@pytest.mark.parametrize(
    ("promised", "leaves", "expected"),
    [
        (promise(2, 3), 3, (3, 4)),  # sent on the last day a seller nearby may send it
        (promise(0, 0), 2, (2, 3)),
        (promise(1, 2, Zone.CITY), 2, (3, 3)),
        (promise(2, 2, Zone.HILL), 1, (3, 3)),
        (promise(5, 7, Zone.REMOTE), 2, (6, 8)),
        (promise(6, 7, Zone.REMOTE), 2, (6, 8)),
    ],
)
def test_the_days_move_with_the_day_it_leaves(
    promised: Promise, leaves: int, expected: tuple[int, int]
) -> None:
    assert days_if_it_leaves(promised, day(leaves)) == (day(expected[0]), day(expected[1]))
