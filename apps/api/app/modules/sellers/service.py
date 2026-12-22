"""The seller panel: own orders and shipping (slice 2); listings, CSV import, dashboard and
payouts (slice 4, ADR 0010). Every query is scoped to the signed-in seller."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import PermissionDeniedError
from app.modules.catalog import service as catalog_service
from app.modules.catalog.service import (
    AddOffer,
    ListingChange,
    ListingInfo,
    ListingView,
    NewListing,
    OfferChanges,
    SizeStock,
    UpdateOffer,
)
from app.modules.checkout.schemas import AddressSnapshot
from app.modules.delivery import service as delivery_service
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Order, OrderStatus
from app.modules.forecasts import service as forecasts_service
from app.modules.media import service as media_service
from app.modules.orders import service as orders_service
from app.modules.questions import service as questions_service
from app.modules.sellers import csv_import
from app.modules.sellers.schemas import (
    DashboardOrders,
    ImportProblem,
    ImportReport,
    ImportRow,
    ListingCounts,
    ListingPage,
    NewListingRequest,
    NewSize,
    OffersUpdate,
    OfferUpdate,
    PackingSlip,
    PayoutEntry,
    PhotosRequest,
    ReturnDecision,
    SalesPoint,
    SellerDashboard,
    SellerListing,
    SellerOrder,
    SellerOrderList,
    SellerPayouts,
    SellerReturn,
    SellerReturnPage,
    SizesRequest,
    TopProduct,
)
from app.modules.users import service as users_service

S = OrderStatus
MAX_ATTEMPTS = 3  # docs/state-machines.md T16


def _attempts(session: Session, order: Order) -> int:
    task = delivery_service.latest_task(session, order.id)
    return task.attempt_no if task else 0


def _view(session: Session, order: Order) -> SellerOrder:
    attempts = _attempts(session, order)
    can_ship = order.status in (S.PAID_HELD, S.COD_PENDING) or (
        order.status is S.FAILED_DELIVERY and attempts < MAX_ATTEMPTS
    )
    return SellerOrder(
        id=order.id,
        number=order.number,
        placed_at=order.created_at,
        status=order.status.value,
        payment_method=order.payment_method.value,
        total_paisa=order.subtotal_paisa + order.delivery_fee_paisa,  # coupons: ADR 0015
        deliver_to_district=str(order.checkout.address_snapshot.get("district", "")),
        items=[orders_service.item_response(i) for i in order.items],
        can_ship=can_ship,
        delivery_attempts=attempts,
    )


OrderView = Literal["to_ship", "failed_delivery", "on_the_way", "awaiting_payment"]
# The dashboard counts and the order list use the same queues, so they always agree.
VIEW_STATUSES: dict[OrderView, tuple[OrderStatus, ...]] = {
    "to_ship": (S.PAID_HELD, S.COD_PENDING),
    "failed_delivery": (S.FAILED_DELIVERY,),
    "on_the_way": (S.SHIPPED, S.DELIVERED_AWAITING_OTP),
    "awaiting_payment": (S.PLACED, S.PAYMENT_PENDING),
}
WORK_VIEWS: tuple[OrderView, ...] = ("to_ship", "failed_delivery")
ORDER_PAGE_SIZE = 25


def list_orders(
    session: Session,
    seller_id: uuid.UUID,
    *,
    view: OrderView | None = None,
    q: str = "",
    offset: int = 0,
) -> SellerOrderList:
    """My orders, newest first; a queue I have to work through starts with the longest waiting."""
    orders, total = escrow_service.panel_orders(
        session,
        seller_id=seller_id,
        statuses=VIEW_STATUSES[view] if view else (),
        q=q,
        oldest_first=view in WORK_VIEWS,
        limit=ORDER_PAGE_SIZE,
        offset=offset,
    )
    end = offset + len(orders)
    return SellerOrderList(
        items=[_view(session, o) for o in orders],
        total=total,
        next_offset=end if orders and end < total else None,
    )


def list_returns(session: Session, seller_id: uuid.UUID, *, offset: int = 0) -> SellerReturnPage:
    """Return requests on my orders, longest waiting first (ADR 0022)."""
    rows = escrow_service.return_requests(
        session, seller_id=seller_id, limit=ORDER_PAGE_SIZE, offset=offset
    )
    return _issue_page(session, *rows, S.RETURN_REQUESTED, offset)


def list_disputes(session: Session, seller_id: uuid.UUID, *, offset: int = 0) -> SellerReturnPage:
    """My orders that Cartmandu is deciding: nothing for me to do."""
    rows = escrow_service.disputed_orders(
        session, seller_id=seller_id, limit=ORDER_PAGE_SIZE, offset=offset
    )
    return _issue_page(session, *rows, S.DISPUTED, offset)


def _issue_page(
    session: Session, orders: Sequence[Order], total: int, status: OrderStatus, offset: int
) -> SellerReturnPage:
    end = offset + len(orders)
    return SellerReturnPage(
        items=_issue_views(session, orders, status),
        total=total,
        next_offset=end if orders and end < total else None,
    )


def _issue_views(
    session: Session, orders: Sequence[Order], status: OrderStatus
) -> list[SellerReturn]:
    """Orders with what the buyer last said about them and when they entered `status`."""
    ids = [o.id for o in orders]
    issues = orders_service.issues_for(session, ids)
    entered = escrow_service.latest_events_into(session, ids, status)
    views = []
    for order in orders:
        said = issues.get(order.id, [])
        event = entered.get(order.id)
        views.append(
            SellerReturn(
                **_view(session, order).model_dump(),
                requested_at=event.created_at if event else order.updated_at,
                issue=orders_service.issue_response(said[-1]) if said else None,
            )
        )
    return views


def decide_return(
    session: Session,
    seller_id: uuid.UUID,
    order_id: uuid.UUID,
    body: ReturnDecision,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> SellerOrder:
    order = escrow_service.get_order(session, order_id)
    if order is None or order.seller_id != seller_id:
        raise escrow_service.OrderNotFoundError()  # never reveal other sellers' orders
    order = orders_service.decide_return(
        session,
        order_id,
        body.decision,
        actor=Actor(ActorRole.SELLER, seller_id),
        reason=body.note,
        idempotency_key=f"seller-return:{order_id}:{idempotency_key}",
        request_id=request_id,
    )
    return _view(session, order)


def ship(
    session: Session,
    seller_id: uuid.UUID,
    order_id: uuid.UUID,
    *,
    idempotency_key: str,
    request_id: str | None = None,
) -> SellerOrder:
    order = escrow_service.get_order(session, order_id)
    if order is None or order.seller_id != seller_id:
        raise escrow_service.OrderNotFoundError()  # never reveal other sellers' orders
    order = delivery_service.ship(
        session,
        order_id,
        actor=Actor(ActorRole.SELLER, seller_id),
        idempotency_key=f"{seller_id}:{idempotency_key}",
        request_id=request_id,
    )
    return _view(session, order)


# --- Listings ----------------------------------------------------------------------------------


def listing_view(item: ListingInfo) -> SellerListing:
    return SellerListing(
        offer_id=item.offer_id,
        product_slug=item.product_slug,
        name_en=item.name_en,
        name_ne=item.name_ne,
        brand=item.brand,
        sku=item.sku,
        variant_attributes=item.variant_attributes,
        category_slug=item.category_slug,
        image=item.image,
        mrp_paisa=item.mrp_paisa,
        price_paisa=item.price_paisa,
        delivery_fee_paisa=item.delivery_fee_paisa,
        stock=item.stock,
        cod_available=item.cod_available,
        delivery_days_min=item.delivery_days_min,
        delivery_days_max=item.delivery_days_max,
        is_active=item.is_active,
        low_stock=item.low_stock,
        updated_at=item.updated_at,
        photos=list(item.photos),
        can_edit_photos=item.own_product,
        can_add_sizes=item.own_product,
    )


def _counts(session: Session, seller_id: uuid.UUID) -> ListingCounts:
    return ListingCounts(**catalog_service.listing_counts(session, seller_id))


def list_listings(
    session: Session,
    seller_id: uuid.UUID,
    *,
    q: str | None,
    view: ListingView,
    offset: int,
) -> ListingPage:
    size = catalog_service.LISTING_PAGE_SIZE
    items, total = catalog_service.seller_listings(
        session, seller_id, q=q, view=view, offset=offset, limit=size, whole_products=True
    )
    following = offset + len(items)
    return ListingPage(
        items=[listing_view(i) for i in items],
        total=total,
        counts=_counts(session, seller_id),
        next_offset=following if following < total else None,
    )


class SellerNotVerifiedError(PermissionDeniedError):
    code = "seller_not_verified"
    title = "Your seller account is not verified yet"


def require_verified(session: Session, seller_id: uuid.UUID) -> None:
    """Only a verified business changes what buyers see (ADR 0010). Viewing, exporting and
    checking a CSV stay open, so a new seller can prepare while waiting."""
    summary = users_service.get_seller_summaries(session, [seller_id]).get(seller_id)
    if summary is None or not summary.verified:
        raise SellerNotVerifiedError()


def create_listing(
    session: Session, seller_id: uuid.UUID, body: NewListingRequest
) -> SellerListing:
    require_verified(session, seller_id)
    images = media_service.attach(
        session, seller_id, body.photo_ids, media_service.MediaPurpose.PRODUCT, alt=body.name_en
    )
    item = catalog_service.create_listing(
        session,
        seller_id,
        NewListing(
            name_en=body.name_en,
            name_ne=body.name_ne,
            brand=body.brand,
            description=body.description,
            category_slug=body.category,
            sku=body.sku,
            mrp_paisa=body.mrp_paisa,
            price_paisa=body.price_paisa,
            stock=body.stock or 0,
            sizes=_size_stocks(body.sizes),
            delivery_fee_paisa=body.delivery_fee_paisa,
            cod_available=body.cod_available,
            delivery_days_min=body.delivery_days_min,
            delivery_days_max=body.delivery_days_max,
            images=tuple(images),
        ),
    )
    return listing_view(item)


def _size_stocks(sizes: Sequence[NewSize]) -> tuple[SizeStock, ...]:
    return tuple(SizeStock(s.size, s.stock) for s in sizes)


def add_sizes(
    session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID, body: SizesRequest
) -> list[SellerListing]:
    require_verified(session, seller_id)
    added = catalog_service.add_sizes(session, seller_id, offer_id, _size_stocks(body.sizes))
    return [listing_view(i) for i in added]


def set_photos(
    session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID, body: PhotosRequest
) -> SellerListing:
    """Replace the photos of a product this seller added (ADR 0023)."""
    require_verified(session, seller_id)
    name, current = catalog_service.own_product_photos(session, seller_id, offer_id)
    images = media_service.attach(
        session, seller_id, body.photo_ids, media_service.MediaPurpose.PRODUCT, alt=name
    )
    media_service.release(session, current, images)
    return listing_view(catalog_service.set_photos(session, seller_id, offer_id, images))


def update_listing(
    session: Session, seller_id: uuid.UUID, offer_id: uuid.UUID, body: OfferUpdate
) -> SellerListing:
    require_verified(session, seller_id)
    item = catalog_service.update_listing(
        session, seller_id, offer_id, OfferChanges(**body.model_dump())
    )
    return listing_view(item)


def update_listings(
    session: Session, seller_id: uuid.UUID, body: OffersUpdate
) -> list[SellerListing]:
    require_verified(session, seller_id)
    changes = {
        change.offer_id: OfferChanges(**change.model_dump(exclude={"offer_id"}))
        for change in body.offers
    }
    return [listing_view(i) for i in catalog_service.update_listings(session, seller_id, changes)]


# --- CSV import and export -----------------------------------------------------------------------

FIELD_NAMES = {
    "price_paisa": "price",
    "stock": "stock",
    "delivery_fee_paisa": "delivery_fee",
    "cod_available": "cod_available",
    "is_active": "active",
}


def _changes(row: csv_import.Row, current: ListingInfo | None) -> tuple[OfferChanges, list[str]]:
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


def _ignored(row: csv_import.Row, state: catalog_service.SkuState) -> list[str]:
    """Product columns filled in for an existing product that differ from it. A CSV changes the
    seller's offer only, so these are reported rather than silently dropped."""
    checks = [
        ("name_en", row.name_en, state.name_en),
        ("name_ne", row.name_ne, state.name_ne),
        ("brand", row.brand, state.brand),
        ("description", row.description, state.description),
        ("category", row.category, state.category_slug),
    ]
    ignored = [
        col for col, mine, theirs in checks if mine is not None and not _same_text(mine, theirs)
    ]
    if row.mrp_paisa is not None and row.mrp_paisa != state.mrp_paisa:
        ignored.append("mrp_npr")
    return ignored


def import_listings(
    session: Session, seller_id: uuid.UUID, data: bytes, *, apply: bool
) -> ImportReport:
    """Check a CSV and, when `apply` is set and nothing is wrong, save every row at once."""
    if apply:
        require_verified(session, seller_id)
    rows, problems = csv_import.parse(data)
    states = catalog_service.sku_states(session, seller_id, [r.sku for r in rows])
    categories = catalog_service.category_slugs(session) if rows else set()
    # A SKU on a product removed from the shop cannot be reused (the column is unique).
    taken = catalog_service.taken_skus(session, [r.sku for r in rows if r.sku not in states])
    results: list[ImportRow] = []
    changes: list[ListingChange] = []
    for row in rows:
        state = states.get(row.sku)
        if state is None:
            row_problems = []
            if row.sku in taken:
                problems.append(csv_import.Problem(row.line, "sku", "sku_taken"))
                continue
            if row.name_en is None:
                row_problems.append(csv_import.Problem(row.line, "name_en", "required_for_new_sku"))
            if row.category is None:
                row_problems.append(
                    csv_import.Problem(row.line, "category", "required_for_new_sku")
                )
            elif row.category not in categories:
                row_problems.append(csv_import.Problem(row.line, "category", "unknown_category"))
            if row.mrp_paisa is not None and row.price_paisa > row.mrp_paisa:
                row_problems.append(csv_import.Problem(row.line, "price_npr", "price_above_mrp"))
            problems += row_problems
            if row_problems or row.name_en is None or row.category is None:
                continue
            changes.append(
                NewListing(
                    name_en=row.name_en,
                    name_ne=row.name_ne,
                    brand=row.brand,
                    description=row.description,
                    category_slug=row.category,
                    sku=row.sku,
                    mrp_paisa=row.mrp_paisa,
                    price_paisa=row.price_paisa,
                    stock=row.stock,
                    delivery_fee_paisa=row.delivery_fee_paisa or 0,
                    cod_available=True if row.cod_available is None else row.cod_available,
                    is_active=True if row.active is None else row.active,
                )
            )
            results.append(ImportRow(line=row.line, sku=row.sku, action="create", fields=[]))
            continue
        offer_changes, fields = _changes(row, state.offer)
        ignored = _ignored(row, state)
        price_moves = state.offer is None or "price" in fields
        if price_moves and state.mrp_paisa is not None and row.price_paisa > state.mrp_paisa:
            problems.append(csv_import.Problem(row.line, "price_npr", "price_above_mrp"))
            continue
        if state.offer is None:
            changes.append(AddOffer(row.sku, offer_changes))
            results.append(
                ImportRow(line=row.line, sku=row.sku, action="add", fields=[], ignored=ignored)
            )
        elif fields:
            changes.append(UpdateOffer(row.sku, offer_changes))
            results.append(
                ImportRow(
                    line=row.line, sku=row.sku, action="update", fields=fields, ignored=ignored
                )
            )
        else:
            results.append(
                ImportRow(
                    line=row.line, sku=row.sku, action="unchanged", fields=[], ignored=ignored
                )
            )

    applied = apply and not problems
    if applied and changes:
        catalog_service.apply_listing_changes(session, seller_id, changes)

    def count(action: str) -> int:
        return sum(1 for r in results if r.action == action)

    return ImportReport(
        applied=applied,
        created=count("create"),
        added=count("add"),
        updated=count("update"),
        unchanged=count("unchanged"),
        rows=results,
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


# --- Dashboard and payouts -------------------------------------------------------------------

SALES_DAYS = 30


def dashboard(session: Session, seller_id: uuid.UUID) -> SellerDashboard:
    counts = escrow_service.seller_status_counts(session, seller_id)

    def total(*statuses: OrderStatus) -> int:
        return sum(counts[s] for s in statuses)

    sales = escrow_service.seller_sales(session, seller_id, days=SALES_DAYS)
    top = escrow_service.seller_top_items(session, seller_id, days=SALES_DAYS)
    low, _ = catalog_service.seller_listings(session, seller_id, view="low_stock", limit=5)
    return SellerDashboard(
        returns_waiting=total(S.RETURN_REQUESTED),
        unanswered_questions=questions_service.unanswered_count(session, seller_id),
        orders=DashboardOrders(
            to_ship=total(*VIEW_STATUSES["to_ship"]),
            failed_delivery=total(*VIEW_STATUSES["failed_delivery"]),
            on_the_way=total(*VIEW_STATUSES["on_the_way"]),
            awaiting_payment=total(*VIEW_STATUSES["awaiting_payment"]),
            returns_and_disputes=total(S.RETURN_REQUESTED, S.DISPUTED),
            completed=total(S.COMPLETED),
            cancelled_or_refunded=total(S.CANCELLED, S.REFUNDED),
        ),
        sales_days=SALES_DAYS,
        sales=[SalesPoint(day=d.day, orders=d.orders, gross_paisa=d.gross_paisa) for d in sales],
        sales_orders=sum(d.orders for d in sales),
        sales_gross_paisa=sum(d.gross_paisa for d in sales),
        top_products=[
            TopProduct(
                product_slug=t.product_slug,
                name_en=t.name_en,
                units=t.units,
                gross_paisa=t.gross_paisa,
            )
            for t in top
        ],
        listings=_counts(session, seller_id),
        low_stock=[listing_view(i) for i in low],
        restock_alerts=forecasts_service.alert_count(session, seller_id, now=datetime.now(UTC)),
    )


PAYOUT_PAGE_SIZE = 50
PayoutKind = Literal["released", "refunded_after_completion", "other"]
KINDS: dict[str, PayoutKind] = {
    "escrow_released": "released",
    "refund_after_completion": "refunded_after_completion",
}


def payouts(session: Session, seller_id: uuid.UUID, *, offset: int) -> SellerPayouts:
    money = escrow_service.seller_money(session, seller_id)
    entries, count = escrow_service.seller_postings(
        session, seller_id, limit=PAYOUT_PAGE_SIZE, offset=offset
    )
    return SellerPayouts(
        balance_paisa=money.balance_paisa,
        released_paisa=money.released_paisa,
        clawed_back_paisa=money.clawed_back_paisa,
        commission_paisa=money.commission_paisa,
        commission_bps=get_settings().platform_commission_bps,
        held_paisa=money.held_paisa,
        entries=[
            PayoutEntry(
                at=e.at,
                order_id=e.order_id,
                order_number=e.order_number,
                kind=KINDS.get(e.reason, "other"),
                gross_paisa=e.gross_paisa,
                commission_paisa=e.commission_paisa,
                net_paisa=e.net_paisa,
            )
            for e in entries
        ],
        total=count,
        next_offset=offset + PAYOUT_PAGE_SIZE if offset + PAYOUT_PAGE_SIZE < count else None,
    )


# Cash is still to be collected in these states (afterwards the rider has it, or none is due).
_COD_UNCOLLECTED = (S.COD_PENDING, S.SHIPPED, S.FAILED_DELIVERY)


def packing_slip(session: Session, seller_id: uuid.UUID, order_id: uuid.UUID) -> PackingSlip:
    order = escrow_service.get_order(session, order_id)
    if order is None or order.seller_id != seller_id:
        raise escrow_service.OrderNotFoundError()  # never reveal other sellers' orders
    shop = users_service.get_seller_summaries(session, [seller_id]).get(seller_id)
    cod = order.payment_method.value == "cod" and order.status in _COD_UNCOLLECTED
    return PackingSlip(
        number=order.number,
        placed_at=order.created_at,
        status=order.status.value,
        payment_method=order.payment_method.value,
        shop_name=shop.business_name if shop else "",
        ships_from_district=order.ships_from_district,
        items=[orders_service.item_response(i) for i in order.items],
        address=AddressSnapshot.model_validate(order.checkout.address_snapshot),
        cod_to_collect_paisa=order.total_paisa - order.deposit_paisa if cod else 0,
        is_gift=order.is_gift,
        gift_message=order.gift_message,
    )
