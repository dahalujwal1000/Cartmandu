"""UCI Online Retail II (data source row 4, CC BY 4.0) to daily units per product.

Standard library only, and reads the archive without extracting it, so it can be run isolated
on the downloaded file (AGENTS.md: downloaded data is untrusted):

    python -I services/ml/training/forecast/retail.py \
        data/raw/online_retail_ii/online_retail_ii.zip data/raw/online_retail_ii/daily_units.csv

Keeps sales lines only: no cancellations (invoice starting with C), no zero or negative
quantities, and only product codes (five digits, maybe a letter), which drops postage, fees and
manual adjustments. The two yearly sheets overlap (1 to 9 December 2010); the second sheet's
rows for those days are dropped. Writes date, stock_code, units for the TOP products by total
units sold, one row per product and day with sales (missing days mean zero). Customer IDs,
countries, descriptions and prices are never read.
"""

import csv
import io
import re
import sys
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import IO
from xml.etree.ElementTree import iterparse

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
EXCEL_EPOCH = datetime(1899, 12, 30)
PRODUCT_CODE = re.compile(r"^\d{5}[A-Za-z]{0,2}$")
TOP = 300
WANTED = {"A": "invoice", "B": "code", "D": "quantity", "E": "when"}


def _open(book: zipfile.ZipFile, member: str) -> IO[bytes]:
    """Open an XML member, refusing any with a document type declaration: entity tricks (such as
    "billion laughs") need one, and a real workbook has none."""
    with book.open(member) as f:
        head = f.read(4096)
    if b"<!DOCTYPE" in head or b"<!ENTITY" in head:
        raise ValueError(f"{member} declares a document type; refusing to parse it")
    return book.open(member)


def _strings(book: zipfile.ZipFile) -> list[str]:
    out = []
    for _, el in iterparse(_open(book, "xl/sharedStrings.xml")):  # noqa: S314 (checked by _open)
        if el.tag == f"{NS}si":
            out.append("".join(t.text or "" for t in el.iter(f"{NS}t")))
            el.clear()
    return out


def _rows(book: zipfile.ZipFile, sheet: str, strings: list[str]):  # type: ignore[no-untyped-def]
    for _, el in iterparse(_open(book, sheet)):  # noqa: S314 (checked by _open)
        if el.tag != f"{NS}row":
            continue
        row: dict[str, str] = {}
        for c in el.iter(f"{NS}c"):
            col = re.sub(r"\d", "", c.get("r", ""))
            if col not in WANTED:
                continue
            v = c.find(f"{NS}v")
            if v is None or v.text is None:
                continue
            row[WANTED[col]] = strings[int(v.text)] if c.get("t") == "s" else v.text
        el.clear()
        yield row


def daily_units(archive: Path) -> dict[tuple[date, str], int]:
    with zipfile.ZipFile(archive) as outer:
        book = zipfile.ZipFile(io.BytesIO(outer.read("online_retail_II.xlsx")))
    strings = _strings(book)
    units: dict[tuple[date, str], int] = defaultdict(int)
    first_sheet_end: date | None = None
    for sheet in ("xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"):
        last: date | None = None
        for row in _rows(book, sheet, strings):
            try:
                quantity = int(float(row["quantity"]))
                day = (EXCEL_EPOCH + timedelta(days=float(row["when"]))).date()
            except (KeyError, ValueError):
                continue  # the header row, or an empty cell
            code = row.get("code", "").strip().upper()
            if row.get("invoice", "").upper().startswith("C") or quantity <= 0:
                continue
            if not PRODUCT_CODE.match(code):
                continue
            if first_sheet_end is not None and day <= first_sheet_end:
                continue  # already counted from the first sheet
            units[(day, code)] += quantity
            last = day if last is None or day > last else last
        if first_sheet_end is None:
            first_sheet_end = last
    return units


def main(archive: str, out: str) -> None:
    units = daily_units(Path(archive))
    totals: Counter[str] = Counter()
    for (_, code), n in units.items():
        totals[code] += n
    keep = {code for code, _ in totals.most_common(TOP)}
    rows = sorted((d, c, n) for (d, c), n in units.items() if c in keep)
    with open(out, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["date", "stock_code", "units"])
        writer.writerows((d.isoformat(), c, n) for d, c, n in rows)
    days = sorted({d for d, _, _ in rows})
    print(f"{len(keep)} products, {len(rows)} product-days, {days[0]} to {days[-1]}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
