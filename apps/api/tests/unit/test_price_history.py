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
    return [PricePoint(day=TODAY - timedelta(days=i), price_paisa=p) for i, p in enumerate(prices)]


@pytest.mark.parametrize(
    ("current", "history", "expected"),
    [
        (900, points(1000, 1000, 900), True),  # dropped to the lowest
        (900, points(900, 900, 900), False),  # never changed: no badge
        (950, points(1000, 900, 950), False),  # was cheaper earlier in the window
        (None, points(1000), False),  # no active offer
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
