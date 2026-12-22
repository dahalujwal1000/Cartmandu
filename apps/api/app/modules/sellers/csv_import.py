"""Reading and writing a seller's listings CSV (pure functions, unit tested; ADR 0010).

One row per SKU. A SKU the catalogue knows updates the seller's offer (or starts one); a new SKU
creates a product, which needs `name_en` and `category`. New SKUs with the same name and category
and a `size` each are the sizes of one product (ADR 0040). Money is in rupees with at most two
decimals and becomes integer paisa here, never a float. Values that start like a spreadsheet
formula are written with a leading apostrophe and read back without it.
"""

import csv
import io
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from decimal import Decimal
from typing import TypeVar

from app.modules.catalog import service as catalog_service
from app.modules.catalog.sizes import MAX_SIZE_LENGTH

MAX_BYTES = 1_000_000
MAX_ROWS = 1_000
COLUMNS = (
    "sku",
    "name_en",
    "name_ne",
    "size",
    "category",
    "brand",
    "description",
    "mrp_npr",
    "price_npr",
    "stock",
    "delivery_fee_npr",
    "cod_available",
    "active",
)
REQUIRED = ("sku", "price_npr", "stock")
EXPORT_COLUMNS = (
    "sku",
    "name_en",
    "size",
    "category",
    "brand",
    "mrp_npr",
    "price_npr",
    "stock",
    "delivery_fee_npr",
    "cod_available",
    "active",
)
TEXT_LIMITS = {
    "name_en": 200,
    "name_ne": 200,
    "size": MAX_SIZE_LENGTH,
    "brand": 80,
    "category": 80,
    "description": 4000,
}
FORMULA_START = ("=", "+", "-", "@", "\t", "\r")
_MONEY = re.compile(r"^\d+(\.\d{1,2})?$")
_MONEY_PREFIX = re.compile(r"^(rs\.?|npr|रु\.?)\s*", re.IGNORECASE)
_YES = {"yes", "y", "true", "1"}
_NO = {"no", "n", "false", "0"}
T = TypeVar("T")


@dataclass(frozen=True)
class Problem:
    """Something wrong with the file. `line` is 0 for the whole file, 1 for the header row."""

    line: int
    column: str | None
    code: str


@dataclass(frozen=True)
class Row:
    line: int
    sku: str
    price_paisa: int
    stock: int
    delivery_fee_paisa: int | None = None
    cod_available: bool | None = None
    active: bool | None = None
    name_en: str | None = None
    name_ne: str | None = None
    size: str | None = None
    category: str | None = None
    brand: str | None = None
    description: str | None = None
    mrp_paisa: int | None = None


class CellError(ValueError):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def to_paisa(text: str) -> int:
    """'1,250.50', 'Rs. 1250.5' or 'रु 1250' to paisa."""
    value = _MONEY_PREFIX.sub("", text.strip()).replace(",", "").replace(" ", "")
    if not _MONEY.match(value):
        if re.match(r"^\d+\.\d{3,}$", value):
            raise CellError("too_many_decimals")
        raise CellError("bad_money")
    return int(Decimal(value) * 100)


def to_int(text: str) -> int:
    value = text.strip().replace(",", "")
    if not value.isdigit():
        raise CellError("bad_number")
    return int(value)


def to_bool(text: str) -> bool:
    value = text.strip().lower()
    if value in _YES:
        return True
    if value in _NO:
        return False
    raise CellError("bad_bool")


def clean_text(text: str, *, multiline: bool = False) -> str | None:
    value = text.strip()
    if len(value) > 1 and value[0] == "'" and value[1] in FORMULA_START[:4]:
        value = value[1:]  # our own export's formula guard
    if not multiline:
        value = re.sub(r"\s+", " ", value)
    return value or None


def _in_range(value: int, low: int, high: int) -> int:
    if not low <= value <= high:
        raise CellError("out_of_range")
    return value


class _Cells:
    """One record's cells, read column by column; problems are collected, not raised."""

    def __init__(self, line: int, cells: dict[str, str]) -> None:
        self.line = line
        self.cells = cells
        self.problems: list[Problem] = []

    def read(self, column: str, convert: Callable[[str], T]) -> T | None:
        raw = self.cells.get(column, "")
        if raw.strip() == "":
            return None
        try:
            return convert(raw)
        except CellError as exc:
            self.problems.append(Problem(self.line, column, exc.code))
            return None

    def required(self, column: str, convert: Callable[[str], T]) -> T | None:
        if self.cells.get(column, "").strip() == "":
            self.problems.append(Problem(self.line, column, "required"))
            return None
        return self.read(column, convert)

    def text(self, column: str) -> str | None:
        value = clean_text(self.cells.get(column, ""), multiline=column == "description")
        if value is not None and len(value) > TEXT_LIMITS[column]:
            self.problems.append(Problem(self.line, column, "too_long"))
            return None
        return value


def _money(low: int, high: int) -> Callable[[str], int]:
    return lambda raw: _in_range(to_paisa(raw), low, high)


def _row(line: int, cells: dict[str, str]) -> tuple[Row | None, list[Problem]]:
    c = _Cells(line, cells)
    sku = clean_text(cells.get("sku", ""))
    if sku is None:
        c.problems.append(Problem(line, "sku", "required"))
    elif not catalog_service.SKU_PATTERN.match(sku):
        c.problems.append(Problem(line, "sku", "bad_sku"))
    price = c.required("price_npr", _money(1, catalog_service.MAX_PRICE_PAISA))
    stock = c.required("stock", lambda raw: _in_range(to_int(raw), 0, catalog_service.MAX_STOCK))
    fee = c.read("delivery_fee_npr", _money(0, catalog_service.MAX_DELIVERY_FEE_PAISA))
    mrp = c.read("mrp_npr", _money(1, catalog_service.MAX_PRICE_PAISA))
    cod = c.read("cod_available", to_bool)
    active = c.read("active", to_bool)
    name_en, name_ne, brand = c.text("name_en"), c.text("name_ne"), c.text("brand")
    category, description, size = c.text("category"), c.text("description"), c.text("size")
    if c.problems or sku is None or price is None or stock is None:
        return None, c.problems
    row = Row(
        line=line,
        sku=sku,
        price_paisa=price,
        stock=stock,
        delivery_fee_paisa=fee,
        cod_available=cod,
        active=active,
        name_en=name_en,
        name_ne=name_ne,
        size=size,
        category=category.lower() if category else None,
        brand=brand,
        description=description,
        mrp_paisa=mrp,
    )
    return row, []


def parse(data: bytes) -> tuple[list[Row], list[Problem]]:
    """Read the file. Rows with a problem are left out of the rows and reported instead."""
    if len(data) > MAX_BYTES:
        return [], [Problem(0, None, "file_too_large")]
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return [], [Problem(0, None, "not_utf8")]
    if not text.strip():
        return [], [Problem(0, None, "empty_file")]

    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        header = next(reader)
    except csv.Error:
        return [], [Problem(1, None, "bad_csv")]
    names = [h.strip().lower() for h in header]
    problems = [Problem(1, n, "unknown_column") for n in names if n and n not in COLUMNS]
    problems += [
        Problem(1, n, "duplicate_column") for n in sorted(set(names)) if names.count(n) > 1 and n
    ]
    problems += [Problem(1, c, "missing_column") for c in REQUIRED if c not in names]
    if problems:
        return [], problems

    rows: list[Row] = []
    seen: dict[str, int] = {}
    count = 0
    start = reader.line_num + 1
    while True:
        try:
            record = next(reader)
        except StopIteration:
            break
        except csv.Error:
            problems.append(Problem(start, None, "bad_csv"))
            break
        line, start = start, reader.line_num + 1
        if not any(cell.strip() for cell in record):
            continue
        count += 1
        if count > MAX_ROWS:
            problems.append(Problem(0, None, "too_many_rows"))
            break
        extra = record[len(names) :]
        if any(cell.strip() for cell in extra):
            problems.append(Problem(line, None, "too_many_cells"))
            continue
        cells = dict(zip(names, record, strict=False))
        row, row_problems = _row(line, cells)
        if row is not None and row.sku in seen:
            row_problems = [Problem(line, "sku", "duplicate_sku")]
            row = None
        if row is not None:
            seen[row.sku] = line
            rows.append(row)
        problems += row_problems
    if count == 0 and not problems:
        problems.append(Problem(0, None, "no_rows"))
    return rows, problems


def rupees(paisa: int) -> str:
    whole, part = divmod(paisa, 100)
    return f"{whole}.{part:02d}" if part else str(whole)


def _cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "yes" if value else "no"
    text = str(value)
    return f"'{text}" if text.startswith(FORMULA_START) else text


def write(listings: Iterable[catalog_service.ListingInfo]) -> str:
    """The seller's listings as CSV, with a byte-order mark so Excel reads Nepali text."""
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(EXPORT_COLUMNS)
    for item in listings:
        writer.writerow(
            [
                _cell(v)
                for v in (
                    item.sku,
                    item.name_en,
                    item.variant_attributes.get("size"),
                    item.category_slug,
                    item.brand,
                    rupees(item.mrp_paisa) if item.mrp_paisa is not None else None,
                    rupees(item.price_paisa),
                    item.stock,
                    rupees(item.delivery_fee_paisa),
                    item.cod_available,
                    item.is_active,
                )
            ]
        )
    return "\ufeff" + out.getvalue()
