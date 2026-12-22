"""What a seller's CSV would do, line by line, and saving it (ADR 0010; sizes: ADR 0040)."""

import uuid
from collections.abc import Sequence
from dataclasses import replace
from typing import Any

from sqlalchemy.orm import Session

from app.modules.catalog import service as catalog_service
from app.modules.catalog.service import (
    AddOffer,
    AddSize,
    ListingChange,
    ListingInfo,
    NewListing,
    OfferChanges,
    ProductFacts,
    SizeStock,
    SkuState,
    UpdateOffer,
)
from app.modules.catalog.sizes import MAX_SIZES, clean_size
from app.modules.sellers import csv_import
from app.modules.sellers.csv_import import Problem, Row
from app.modules.sellers.schemas import ImportAction, ImportProblem, ImportReport, ImportRow
from app.modules.sellers.service import require_verified

FIELD_NAMES = {
    "price_paisa": "price",
    "stock": "stock",
    "delivery_fee_paisa": "delivery_fee",
    "cod_available": "cod_available",
    "is_active": "active",
}


def _changes(row: Row, current: ListingInfo | None = None) -> tuple[OfferChanges, list[str]]:
    """The offer fields this row sets: all of them for a new offer, only differences for an
    existing one (an empty optional cell keeps the current value)."""
    wanted: dict[str, Any] = {
        "price_paisa": row.price_paisa,
        "stock": row.stock,
        "delivery_fee_paisa": row.delivery_fee_paisa,
        "cod_available": row.cod_available,
        "is_active": row.active,
    }
    if current is None:
        return OfferChanges(**wanted), []
    diff = {k: v for k, v in wanted.items() if v is not None and getattr(current, k) != v}
    return OfferChanges(**diff), [FIELD_NAMES[k] for k in diff]


def _same_text(a: str | None, b: str | None) -> bool:
    return " ".join((a or "").split()) == " ".join((b or "").split())


def _ignored(row: Row, product: ProductFacts) -> list[str]:
    """Product columns filled in for an existing product that differ from it. A CSV changes the
    seller's offer only, so these are reported rather than silently dropped."""
    checks = [
        ("name_en", row.name_en, product.name_en),
        ("name_ne", row.name_ne, product.name_ne),
        ("brand", row.brand, product.brand),
        ("description", row.description, product.description),
        ("category", row.category, product.category_slug),
    ]
    ignored = [
        col for col, mine, theirs in checks if mine is not None and not _same_text(mine, theirs)
    ]
    if row.mrp_paisa is not None and row.mrp_paisa != product.mrp_paisa:
        ignored.append("mrp_npr")
    return ignored


class _Check:
    """Goes through the lines in order and collects what each one does or what is wrong with it.
    Lines with a new SKU and the same name, category and a size each are one product."""

    def __init__(self, session: Session, seller_id: uuid.UUID, rows: Sequence[Row]) -> None:
        skus = [r.sku for r in rows]
        self.states = catalog_service.sku_states(session, seller_id, skus)
        # A SKU on a product removed from the shop cannot be reused (the column is unique).
        self.taken = catalog_service.taken_skus(session, [s for s in skus if s not in self.states])
        self.categories = catalog_service.category_slugs(session) if rows else set()
        names = {r.name_en for r in rows if r.name_en and r.sku not in self.states}
        self.own = catalog_service.own_products(session, seller_id, names)
        self.changes: list[ListingChange] = []
        self.results: list[ImportRow] = []
        self.problems: list[Problem] = []
        for row in rows:
            state = self.states.get(row.sku)
            if state is not None:
                self._known_sku(row, state)
            else:
                self._new_sku(row)

    def _wrong(self, row: Row, column: str, code: str) -> None:
        self.problems.append(Problem(row.line, column, code))

    def _does(
        self, row: Row, action: ImportAction, fields: Sequence[str] = (), **details: Any
    ) -> None:
        self.results.append(
            ImportRow(line=row.line, sku=row.sku, action=action, fields=list(fields), **details)
        )

    def _known_sku(self, row: Row, state: SkuState) -> None:
        changes, fields = _changes(row, state.offer)
        ignored = _ignored(row, state.product)
        if row.size and clean_size(row.size, state.product.category_slug) != state.size:
            ignored.append("size")
        mrp = state.product.mrp_paisa
        price_moves = state.offer is None or "price" in fields
        if price_moves and mrp is not None and row.price_paisa > mrp:
            self._wrong(row, "price_npr", "price_above_mrp")
        elif state.offer is None:
            self.changes.append(AddOffer(row.sku, changes))
            self._does(row, "add", ignored=ignored)
        elif fields:
            self.changes.append(UpdateOffer(row.sku, changes))
            self._does(row, "update", fields, ignored=ignored)
        else:
            self._does(row, "unchanged", ignored=ignored)

    def _new_sku(self, row: Row) -> None:
        name, category = row.name_en or "", row.category or ""
        product = self.own.get((name.lower(), category))
        if product is not None and product.sizes and row.size is None:
            self._wrong(row, "size", "needs_size")  # also a file from before it had sizes
        elif row.sku in self.taken:
            self._wrong(row, "sku", "sku_taken")
        elif not name or category not in self.categories:
            if not name:
                self._wrong(row, "name_en", "required_for_new_sku")
            if category not in self.categories:
                code = "unknown_category" if category else "required_for_new_sku"
                self._wrong(row, "category", code)
        elif product is not None and row.size is not None:
            self._one_more_size(row, product, clean_size(row.size, category))
        else:
            size = clean_size(row.size, category) if row.size else None
            self._new_product(row, name, category, size)

    def _new_product(self, row: Row, name: str, category: str, size: str | None) -> None:
        if row.mrp_paisa is not None and row.price_paisa > row.mrp_paisa:
            self._wrong(row, "price_npr", "price_above_mrp")
            return
        self.changes.append(
            NewListing(
                name_en=name,
                name_ne=row.name_ne,
                brand=row.brand,
                description=row.description,
                category_slug=category,
                sku=None if size else row.sku,
                mrp_paisa=row.mrp_paisa,
                price_paisa=row.price_paisa,
                stock=row.stock,
                delivery_fee_paisa=row.delivery_fee_paisa or 0,
                cod_available=True if row.cod_available is None else row.cod_available,
                is_active=True if row.active is None else row.active,
                sizes=(SizeStock(size, row.stock, row.sku),) if size else (),
            )
        )
        self.own[(name.lower(), category)] = ProductFacts(
            mrp_paisa=row.mrp_paisa,
            name_en=name,
            name_ne=row.name_ne,
            brand=row.brand,
            description=row.description,
            category_slug=category,
            sizes=frozenset([size] if size else []),
        )
        self._does(row, "create", size=size)

    def _one_more_size(self, row: Row, product: ProductFacts, size: str) -> None:
        if not product.sizes:
            self._wrong(row, "size", "in_one_size")
        elif size in product.sizes:
            self._wrong(row, "size", "size_taken")
        elif len(product.sizes) == MAX_SIZES:
            self._wrong(row, "size", "too_many_sizes")
        elif product.mrp_paisa is not None and row.price_paisa > product.mrp_paisa:
            self._wrong(row, "price_npr", "price_above_mrp")
        else:
            key = (product.name_en.lower(), product.category_slug)
            self.own[key] = replace(product, sizes=product.sizes | {size})
            changes, _ = _changes(row)
            self.changes.append(AddSize(key, SizeStock(size, row.stock, row.sku), changes))
            ignored = [c for c in _ignored(row, product) if c != "name_en"]
            self._does(row, "size", size=size, ignored=ignored)


def import_listings(
    session: Session, seller_id: uuid.UUID, data: bytes, *, apply: bool
) -> ImportReport:
    """Check a CSV and, when `apply` is set and nothing is wrong, save every row at once."""
    if apply:
        require_verified(session, seller_id)
    rows, unreadable = csv_import.parse(data)
    check = _Check(session, seller_id, rows)
    problems = unreadable + check.problems
    applied = apply and not problems
    if applied and check.changes:
        catalog_service.apply_listing_changes(session, seller_id, check.changes)

    def count(action: ImportAction) -> int:
        return sum(1 for r in check.results if r.action == action)

    return ImportReport(
        applied=applied,
        created=count("create"),
        sizes=count("size"),
        added=count("add"),
        updated=count("update"),
        unchanged=count("unchanged"),
        rows=check.results,
        problems=[
            ImportProblem(line=p.line, column=p.column, code=p.code)
            for p in sorted(problems, key=lambda p: (p.line, p.column or ""))
        ],
    )


def export_listings(session: Session, seller_id: uuid.UUID) -> str:
    """All of the seller's listings as CSV, in the format the import reads."""
    listings: list[ListingInfo] = []
    while True:
        page, total = catalog_service.seller_listings(
            session, seller_id, offset=len(listings), limit=csv_import.MAX_ROWS
        )
        listings += page
        if not page or len(listings) >= total:
            break
    return csv_import.write(listings)
