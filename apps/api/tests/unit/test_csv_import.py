"""Reading and writing the seller listings CSV (ADR 0010). No database."""

import uuid
from datetime import UTC, datetime

import pytest

from app.modules.catalog.service import ListingInfo
from app.modules.sellers import csv_import
from app.modules.sellers.csv_import import Problem, parse, to_bool, to_paisa


def csv(*lines: str) -> bytes:
    return ("\r\n".join(lines) + "\r\n").encode()


HEADER = "sku,price_npr,stock"


@pytest.mark.parametrize(
    ("text", "paisa"),
    [
        ("1500", 150_000),
        ("1,500", 150_000),
        ("1500.5", 150_050),
        ("1500.05", 150_005),
        ("Rs. 1,250.50", 125_050),
        ("NPR 99", 9_900),
        ("रु 10", 1_000),
        (" 0.01 ", 1),
    ],
)
def test_rupees_become_whole_paisa(text: str, paisa: int) -> None:
    assert to_paisa(text) == paisa


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("12.345", "too_many_decimals"),
        ("abc", "bad_money"),
        ("-5", "bad_money"),
        ("1e3", "bad_money"),
    ],
)
def test_bad_money(text: str, code: str) -> None:
    with pytest.raises(csv_import.CellError) as exc:
        to_paisa(text)
    assert exc.value.code == code


@pytest.mark.parametrize(
    ("text", "value"),
    [("yes", True), ("Y", True), ("TRUE", True), ("1", True), ("no", False), ("0", False)],
)
def test_yes_and_no(text: str, value: bool) -> None:
    assert to_bool(text) is value


def test_a_minimal_file_reads_as_rows() -> None:
    rows, problems = parse(csv(HEADER, "SKU-1,1500,8", "SKU-2,99.50,0"))

    assert problems == []
    assert [(r.line, r.sku, r.price_paisa, r.stock) for r in rows] == [
        (2, "SKU-1", 150_000, 8),
        (3, "SKU-2", 9_950, 0),
    ]
    assert rows[0].delivery_fee_paisa is None and rows[0].active is None  # empty keeps the value


def test_all_columns_and_excels_byte_order_mark() -> None:
    data = "\ufeff" + (
        "SKU,Name_EN,name_ne,category,brand,description,mrp_npr,price_npr,stock,"
        "delivery_fee_npr,cod_available,active\r\n"
        'NB-1,"Lokta  notebook",लोक्ता कापी,Stationery,Himali,'
        '"Handmade\nA5",500,450,12,50,no,yes\r\n'
    )

    rows, problems = parse(data.encode())

    assert problems == []
    row = rows[0]
    assert row.name_en == "Lokta notebook" and row.name_ne == "लोक्ता कापी"
    assert row.category == "stationery" and row.description == "Handmade\nA5"
    assert (row.mrp_paisa, row.price_paisa, row.delivery_fee_paisa) == (50_000, 45_000, 5_000)
    assert (row.cod_available, row.active) == (False, True)


def test_line_numbers_count_quoted_newlines() -> None:
    rows, problems = parse(
        csv("sku,price_npr,stock,description", 'A-1,10,1,"two\nlines"', "A-2,abc,1,")
    )

    assert [r.line for r in rows] == [2]
    assert problems == [Problem(4, "price_npr", "bad_money")]


def test_each_bad_cell_is_reported_and_the_row_left_out() -> None:
    rows, problems = parse(
        csv(
            "sku,price_npr,stock,cod_available,name_en",
            "ok-1,10,1,yes,",
            "bad sku,10,1,,",
            "ok-2,,1,,",
            "ok-3,10,-1,maybe,",
            "ok-4,0,1,,",
            "ok-5,10,1,," + "x" * 201,
            "ok-1,10,1,,",
        )
    )

    assert [r.sku for r in rows] == ["ok-1"]
    assert problems == [
        Problem(3, "sku", "bad_sku"),
        Problem(4, "price_npr", "required"),
        Problem(5, "stock", "bad_number"),
        Problem(5, "cod_available", "bad_bool"),
        Problem(6, "price_npr", "out_of_range"),
        Problem(7, "name_en", "too_long"),
        Problem(8, "sku", "duplicate_sku"),
    ]


def test_header_problems_stop_before_the_rows() -> None:
    rows, problems = parse(csv("sku,price,stock,stock", "A-1,10,1,1"))

    assert rows == []
    assert problems == [
        Problem(1, "price", "unknown_column"),
        Problem(1, "stock", "duplicate_column"),
        Problem(1, "price_npr", "missing_column"),
    ]


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"", "empty_file"),
        (b"sku,price_npr,stock\r\n", "no_rows"),
        ("sku,price_npr,stock\r\nA-1,10,1\r\n".encode("utf-16"), "not_utf8"),
        (b"x" * (csv_import.MAX_BYTES + 1), "file_too_large"),
    ],
)
def test_whole_file_problems(data: bytes, code: str) -> None:
    rows, problems = parse(data)

    assert rows == [] and problems == [Problem(0, None, code)]


def test_row_limit() -> None:
    lines = [HEADER] + [f"S-{n},10,1" for n in range(csv_import.MAX_ROWS + 1)]

    rows, problems = parse(csv(*lines))

    assert len(rows) == csv_import.MAX_ROWS
    assert problems == [Problem(0, None, "too_many_rows")]


def test_blank_lines_and_trailing_empty_cells_are_fine_but_extra_values_are_not() -> None:
    rows, problems = parse(csv(HEADER, "", "A-1,10,1,,", ",,", "A-2,10,1,surprise"))

    assert [r.sku for r in rows] == ["A-1"]
    assert problems == [Problem(5, None, "too_many_cells")]


def listing(**overrides: object) -> ListingInfo:
    values: dict[str, object] = {
        "offer_id": uuid.uuid4(),
        "product_slug": "kettle",
        "name_en": "Electric Kettle",
        "name_ne": None,
        "brand": "Himali",
        "sku": "K-1",
        "category_slug": "home-lifestyle",
        "image": None,
        "mrp_paisa": 250_000,
        "price_paisa": 199_950,
        "delivery_fee_paisa": 10_000,
        "stock": 4,
        "cod_available": True,
        "delivery_days_min": 2,
        "delivery_days_max": 4,
        "is_active": False,
        "updated_at": datetime(2026, 12, 8, tzinfo=UTC),
    }
    values.update(overrides)
    return ListingInfo(**values)  # type: ignore[arg-type]


def test_export_reads_back_as_the_same_values() -> None:
    text = csv_import.write([listing()])

    assert text.startswith("\ufeffsku,name_en,size,category,brand,mrp_npr,price_npr,stock,")
    assert "K-1,Electric Kettle,,home-lifestyle,Himali,2500,1999.50,4,100,yes,no" in text
    rows, problems = parse(text.encode())
    assert problems == []
    row = rows[0]
    assert (row.price_paisa, row.stock, row.delivery_fee_paisa) == (199_950, 4, 10_000)
    assert (row.cod_available, row.active, row.mrp_paisa) == (True, False, 250_000)


def test_export_defuses_spreadsheet_formulas_and_import_restores_them() -> None:
    text = csv_import.write([listing(name_en="=HYPERLINK(1)", brand="+brand")])

    assert "'=HYPERLINK(1)" in text and "'+brand" in text
    rows, _ = parse(text.encode())
    assert rows[0].name_en == "=HYPERLINK(1)" and rows[0].brand == "+brand"


def test_a_size_is_one_line_of_at_most_16_characters() -> None:
    header = "sku,price_npr,stock,size\n"

    [row], problems = parse(f"{header}SH-1,900,2, EU  41 \n".encode())
    none, too_long = parse(f"{header}SH-2,900,2,{'x' * 17}\n".encode())

    assert (row.size, problems) == ("EU 41", [])
    assert none == []
    assert [(p.column, p.code) for p in too_long] == [("size", "too_long")]
