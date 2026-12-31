"""Sizes (ADR 0040): one name for each in the whole shop, their order, and what becomes of the
listing a product had before it came in sizes. Used by the sellers' own products (service.py) and
by the sample catalogue (importing.py)."""

import re
import uuid
from collections.abc import Iterable, Sequence
from typing import get_args

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.catalog import repository
from app.modules.catalog.models import PriceHistory, ProductVariant
from app.modules.catalog.schemas import SizeKind

MAX_SIZES = 30  # of one product
MAX_SIZE_LENGTH = 16  # "8-9 years", "100 x 200 cm"
SMALLEST_EU_SHOE = 15  # the first size a child wears; UK sizes end below it

_LETTERS = ("XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL", "6XL")
_SAME_LETTERS = {"2XS": "XXS", "2XL": "XXL", "XXXL": "3XL", "XXXXL": "4XL"}
_EU_SHOE = re.compile(r"EU \d+(?:\.\d+)?")
_WAIST = re.compile(r"\d{2}")
_WITH_SYSTEM = re.compile(r"^(eu|uk|us)\s*(\d+(?:\.\d+)?)$", re.IGNORECASE)
_AGE = re.compile(r"^(\d+)\s*[-\u2013]\s*(\d+)\s*(month|year)s?$", re.IGNORECASE)
_NUMBER = re.compile(r"\d+(?:\.\d+)?")
_NEPALI_AGES = {"महिना": "months", "वर्ष": "years"}
_NEPALI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def clean_size(text: str, category_slug: str) -> str:
    """The name a size has everywhere: "eu41" is "EU 41" and "2xl" is "XXL". A shoe that is only
    "41" is EU 41. The size guide and the buyer's size filter read these names."""
    name = " ".join(text.translate(_NEPALI_DIGITS).split())
    if with_system := _WITH_SYSTEM.match(name):
        return f"{with_system[1].upper()} {with_system[2]}"
    in_english = name
    for nepali, english in _NEPALI_AGES.items():
        in_english = in_english.replace(nepali, english)
    if age := _AGE.match(in_english):
        return f"{age[1]}-{age[2]} {age[3].lower()}s"
    if _NUMBER.fullmatch(name) and "footwear" in category_slug and float(name) >= SMALLEST_EU_SHOE:
        return f"EU {name}"
    letters = _SAME_LETTERS.get(name.upper(), name.upper())
    return letters if letters in _LETTERS else name


def _months(size: str) -> tuple[int, int]:
    """From when to when an age is, "6-9 months" or "2-3 years"."""
    age = _AGE.match(size)
    if not age:
        raise ValueError(f"not an age: {size}")
    unit = 12 if age[3].lower() == "year" else 1
    return int(age[1]) * unit, int(age[2]) * unit


def in_size_order(sizes: Sequence[str]) -> list[str]:
    """From small to large, if they are all letters or differ in their numbers only. Otherwise
    nothing says which is larger, and they stay in the order they were given."""
    if all(size in _LETTERS for size in sizes):
        return sorted(sizes, key=_LETTERS.index)
    if all(_AGE.match(size) for size in sizes):
        return sorted(sizes, key=_months)
    if len({_NUMBER.sub("#", size) for size in sizes}) == 1 and _NUMBER.search(sizes[0]):
        return sorted(sizes, key=lambda size: [float(n) for n in _NUMBER.findall(size)])
    return list(sizes)


def size_kind(size: str, category_slug: str) -> SizeKind | None:
    """What a buyer knows their own size of. A plain number is a waist in inches, but only in
    clothes. None for the rest: a bottle of 500 ml is nobody's size."""
    if _EU_SHOE.fullmatch(size):
        return "shoes"
    if size in _LETTERS:
        return "clothes"
    clothes = "fashion" in category_slug and "footwear" not in category_slug
    return "waist" if clothes and _WAIST.fullmatch(size) else None


def by_kind(found: Iterable[tuple[str, str]]) -> list[tuple[SizeKind, list[str]]]:
    """The buyer's sizes among these (size, category slug), each kind from small to large."""
    kinds: dict[SizeKind, set[str]] = {kind: set() for kind in get_args(SizeKind)}
    for size, category_slug in found:
        if kind := size_kind(size, category_slug):
            kinds[kind].add(size)
    return [(kind, in_size_order(sorted(sizes))) for kind, sizes in kinds.items() if sizes]


def ages_of(found: Iterable[tuple[str, str]]) -> list[str]:
    """The ages among these (size, category slug), youngest first. They are not one of the kinds
    above, because the apps that are out have no heading for a kind they don't know."""
    return in_size_order(sorted({size for size, _ in found if _AGE.match(size)}))


def sized_sku(base: str, size: str) -> str | None:
    """ "SHOE-EU41". None for a size without Latin letters or digits."""
    ending = re.sub(r"[^A-Za-z0-9.]", "", size).upper()
    return f"{base}-{ending}" if ending else None


def put_in_order(variants: Sequence[ProductVariant]) -> None:
    """Number the sizes in the order a buyer sees them."""
    by_place = sorted(variants, key=lambda v: v.position)
    sizes = in_size_order([str(v.attributes["size"]) for v in by_place if "size" in v.attributes])
    for variant in variants:
        if "size" in variant.attributes:
            variant.position = sizes.index(str(variant.attributes["size"]))


def carry_price_history(session: Session, old_offer: uuid.UUID, new_offer: uuid.UUID) -> None:
    """A size takes the past prices along, so that the price graph, the lowest price and the deals
    stay what they were."""
    for row in repository.price_history_of(session, old_offer):
        repository.add(
            session,
            PriceHistory(
                offer_id=new_offer, price_paisa=row.price_paisa, recorded_at=row.recorded_at
            ),
        )


def take_away(session: Session, variant: ProductVariant) -> None:
    """Remove the variant without a size, and its listings. If an order, a cart or a sale points at
    one they stay, hidden and empty: nobody may end up with a size that they didn't choose."""
    try:
        with session.begin_nested():
            repository.delete_variant(session, variant.id)
    except IntegrityError:
        repository.empty_variant(session, variant.id)
    session.expire_all()
