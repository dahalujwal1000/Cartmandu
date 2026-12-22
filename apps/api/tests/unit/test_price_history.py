"""Price history rules: one point per Kathmandu day and the "Lowest in 30 days" badge."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest

from app.modules.catalog.models import PriceHistory
from app.modules.catalog.schemas import PricePoint
from app.modules.catalog.service import (
    InvalidCursorError,
    daily_lowest_prices,
    decode_cursor,
    encode_cursor,
    is_lowest_in_window,
    with_todays_price,
)

TODAY = date(2026, 12, 6)
A, B = uuid.uuid4(), uuid.uuid4()


def row(offer: uuid.UUID, when: datetime, price: int) -> PriceHistory:
    return PriceHistory(offer_id=offer, recorded_at=when, price_paisa=price)


def utc(day: date, hour: int = 6) -> datetime:
    return datetime(day.year, day.month, day.day, hour, tzinfo=UTC)


def test_one_point_per_day_carrying_the_price_forward() -> None:
    history = [row(A, utc(TODAY - timedelta(days=40)), 1000)]

    points = daily_lowest_prices(history, today=TODAY)

    assert len(points) == 30
    assert points[0].day == TODAY - timedelta(days=29)
    assert points[-1].day == TODAY
    assert {p.price_paisa for p in points} == {1000}


def test_lowest_offer_wins_each_day() -> None:
    history = [
        row(A, utc(TODAY - timedelta(days=40)), 1000),
        row(B, utc(TODAY - timedelta(days=40)), 1200),
        row(B, utc(TODAY - timedelta(days=2)), 900),
    ]

    points = daily_lowest_prices(history, today=TODAY)

    assert points[-4].price_paisa == 1000
    assert points[-2].price_paisa == 900
    assert points[-1].price_paisa == 900


def test_days_before_the_first_price_are_left_out() -> None:
    history = [row(A, utc(TODAY - timedelta(days=4)), 1000)]

    points = daily_lowest_prices(history, today=TODAY)

    assert [p.day for p in points] == [TODAY - timedelta(days=i) for i in range(4, -1, -1)]


def test_days_follow_kathmandu_time_not_utc() -> None:
    # 20:00 UTC on 5 Dec is 01:45 on 6 Dec in Kathmandu (UTC+05:45).
    history = [
        row(A, utc(TODAY - timedelta(days=10)), 1000),
        row(A, datetime(2026, 12, 5, 20, 0, tzinfo=UTC), 800),
    ]

    points = {p.day: p.price_paisa for p in daily_lowest_prices(history, today=TODAY)}

    assert points[date(2026, 12, 5)] == 1000
    assert points[date(2026, 12, 6)] == 800


def test_empty_history_gives_no_points() -> None:
    assert daily_lowest_prices([], today=TODAY) == []


def points(*prices: int) -> list[PricePoint]:
    """One price a day, oldest first; the last one is today's."""
    return [
        PricePoint(day=TODAY - timedelta(days=len(prices) - 1 - i), price_paisa=p)
        for i, p in enumerate(prices)
    ]


def test_todays_point_is_what_a_shopper_pays_now() -> None:
    history = points(1000, 900, 900)

    assert [p.price_paisa for p in with_todays_price(history, 800)] == [1000, 900, 800]  # a sale
    # The cheapest seller has sold out, so today costs more than the recorded price.
    assert [p.price_paisa for p in with_todays_price(history, 950)] == [1000, 900, 950]
    assert with_todays_price(history, None) == history  # nobody sells it
    assert with_todays_price([], 800) == []


DEAR_WEEK = (1000,) * 7


@pytest.mark.parametrize(
    ("current", "history", "expected"),
    [
        (900, points(*DEAR_WEEK, 900), True),  # the lowest, after a week at 10% more
        (900, points(*DEAR_WEEK, *[900] * 20), True),  # and still the lowest three weeks later
        (950, points(*DEAR_WEEK, 950), True),  # 5% is enough
        (960, points(*DEAR_WEEK, 960), False),  # 4% is noise
        (900, points(*[900] * 30), False),  # never changed
        (950, points(900, *DEAR_WEEK, 950), False),  # was cheaper earlier in the window
        (900, points(*[900] * 9, *[5000] * 6, 900), False),  # a few dear days do not make a drop
        (900, points(1000, 1000, 900), False),  # three days say nothing about thirty
        (1000, points(*DEAR_WEEK, 900), False),  # today's cheapest seller has no stock left
        (None, points(*DEAR_WEEK, 900), False),  # no active offer
        (900, [], False),  # no history
    ],
)
def test_lowest_in_30_days_badge(
    current: int | None, history: list[PricePoint], expected: bool
) -> None:
    assert is_lowest_in_window(current, history) is expected


def test_cursor_round_trip() -> None:
    assert decode_cursor(None) == 0
    assert decode_cursor(encode_cursor(48)) == 48


@pytest.mark.parametrize("bad", ["garbage", encode_cursor(-1), "eDo1"])  # "eDo1" = "x:5"
def test_invalid_cursor_is_rejected(bad: str) -> None:
    with pytest.raises(InvalidCursorError):
        decode_cursor(bad)
