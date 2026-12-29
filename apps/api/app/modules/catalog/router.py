"""Public catalogue endpoints. HTTP only: parse, call the service, return a schema."""

from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import DbSession
from app.modules.catalog import service
from app.modules.catalog.schemas import (
    CategoryPage,
    CategoryResponse,
    DealPage,
    ProductDetail,
    ProductPage,
    ProductSort,
)
from app.modules.catalog.sizes import MAX_SIZE_LENGTH
from app.modules.search import service as search_service
from app.modules.shops import service as shops_service

router = APIRouter(tags=["catalogue"])


@router.get("/categories", summary="Category tree (top level with subcategories)")
def list_categories(session: DbSession) -> list[CategoryResponse]:
    return service.category_tree(session)


@router.get("/categories/{slug}", summary="One category with its subcategories and parent (N10)")
def category_page(session: DbSession, slug: str) -> CategoryPage:
    return service.category_page(session, slug)


@router.get("/products", summary="Browse products with filters, sorting and paging")
def list_products(
    session: DbSession,
    q: Annotated[
        str | None,
        Query(max_length=200, description="Search: English, Nepali or Romanized (juta, जुत्ता)"),
    ] = None,
    as_typed: Annotated[
        bool, Query(description="Search for exactly this: do not correct its spelling")
    ] = False,
    category: Annotated[str | None, Query(description="Category or subcategory slug")] = None,
    min_price: Annotated[int | None, Query(ge=0, description="Paisa, landed price")] = None,
    max_price: Annotated[int | None, Query(ge=0, description="Paisa, landed price")] = None,
    min_rating: Annotated[
        int | None, Query(ge=1, le=5, description="Average of published reviews, at least")
    ] = None,
    brand: Annotated[
        list[str] | None, Query(max_length=10, description="Any of these brands (repeat)")
    ] = None,
    size: Annotated[
        list[str] | None,
        Query(max_length=20, description='In stock in any of these sizes, "EU 42" (repeat)'),
    ] = None,
    min_discount: Annotated[
        int | None,
        Query(ge=1, le=99, description="In stock, this many percent or more below the MRP"),
    ] = None,
    seller: Annotated[
        str | None, Query(max_length=90, description="A shop slug: only its products")
    ] = None,
    sort: ProductSort = ProductSort.RELEVANCE,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=service.MAX_PAGE_SIZE)] = 24,
) -> ProductPage:
    page = service.list_products(
        session,
        q=q,
        as_typed=as_typed,
        category=category,
        min_price=min_price,
        max_price=max_price,
        min_rating=min_rating,
        brands=[b[:80] for b in brand or []],
        sizes=[s[:MAX_SIZE_LENGTH] for s in size or []],
        min_discount=min_discount,
        seller=seller,
        sort=sort,
        cursor=cursor,
        limit=limit,
    )
    filters = (category, min_price, max_price, min_rating, brand, size, min_discount, seller)
    unfiltered = not any(filters)
    if q and cursor is None and unfiltered and not service.has_what_was_typed(page):
        search_service.record_miss(session, q)  # N3: what shoppers look for and cannot find
    return page


@router.get(
    "/products/{slug}",
    summary="Product page: variants, offers by landed price, 30-day price history",
)
def get_product(slug: str, session: DbSession) -> ProductDetail:
    return service.get_product(session, slug, seller_records=shops_service.public_records)


@router.get(
    "/deals",
    summary="Real deals: at least 10% below the offer's own 30-day median price (N8)",
)
def list_deals(
    session: DbSession,
    drop: Annotated[
        service.DropSize,
        Query(description="deal: 10% or more below the usual price; small: 5 to 9%"),
    ] = "deal",
    sort: service.DealSort = "discount",
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=service.MAX_PAGE_SIZE)] = 24,
    category: Annotated[str | None, Query(description="Category or subcategory slug")] = None,
) -> DealPage:
    return service.list_deals(
        session, drop=drop, limit=limit, cursor=cursor, category=category, sort=sort
    )
