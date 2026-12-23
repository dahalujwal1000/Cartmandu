"""What fits the time of the year. Out of season a product is still sold and found; it only
does not stand in the first places of the home page (an air conditioner in December)."""

from datetime import datetime
from zoneinfo import ZoneInfo

COLD_MONTHS = frozenset({11, 12, 1, 2})
HOT_MONTHS = frozenset({4, 5, 6, 7, 8})
# The product types of the catalogue (`attributes.type`).
COOLING = frozenset({"ac", "fan", "sandal"})
WARMING = frozenset({"heater", "blanket", "jacket", "pashmina"})


def month_now() -> int:
    return datetime.now(ZoneInfo("Asia/Kathmandu")).month


def in_season(product_type: str | None, month: int) -> bool:
    if month in COLD_MONTHS:
        return product_type not in COOLING
    if month in HOT_MONTHS:
        return product_type not in WARMING
    return True
