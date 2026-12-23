"""What is bought in the other half of the year (DESIGN.md, home page)."""

import pytest

from app.modules.catalog.season import in_season


@pytest.mark.parametrize(
    ("kind", "month", "expected"),
    [
        ("ac", 12, False),
        ("ac", 6, True),
        ("heater", 1, True),
        ("heater", 5, False),
        ("sandal", 1, False),
        ("jacket", 7, False),
        ("ac", 3, True),  # spring and autumn: neither is out of place
        ("heater", 10, True),
        ("shoes", 12, True),
        (None, 12, True),  # a seller's own product need not have a type
    ],
)
def test_cooling_waits_for_summer_and_warming_for_winter(
    kind: str | None, month: int, expected: bool
) -> None:
    assert in_season(kind, month) is expected
