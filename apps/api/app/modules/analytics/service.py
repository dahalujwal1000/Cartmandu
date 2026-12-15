"""Seller analytics (Nepal roadmap N16, ADR 0037): daily counts of product views and
add-to-carts, joined with the seller's orders and returns.

Recording only adds to a daily counter (no visitor, cookie or user id). Other modules use this
service, never the models.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.errors import DomainError
from app.modules.analytics.models import CartAddDay, ProductViewDay
from app.modules.analytics.schemas import ProductStats, SellerAnalytics
from app.modules.catalog import service as catalog_service
from app.modules.escrow import service as escrow_service

KATHMANDU = ZoneInfo("Asia/Kathmandu")


WINDOWS = (7, 30)


class AnalyticsWindowError(DomainError):
    status_code = 422
    code = "analytics_window"
    title = "Choose 7 or 30 days"


def _today(now: datetime | None = None) -> date:
    return (now or datetime.now(UTC)).astimezone(KATHMANDU).date()


def record_view(session: Session, slug: str) -> None:
    """Count one opening of a product page. Commits. Unknown products raise 404."""
    product_id = catalog_service.product_ref(session, slug).id
    stmt = insert(ProductViewDay).values(product_id=product_id, day=_today(), views=1)
    session.execute(
        stmt.on_conflict_do_update(
            index_elements=["product_id", "day"],
            set_={"views": ProductViewDay.views + 1},
        )
    )
    session.commit()


def record_cart_add(session: Session, product_slug: str, seller_id: uuid.UUID) -> None:
    """Count one add-to-cart of a seller's offer. Does not commit: the cart does."""
    product_id = catalog_service.product_ref(session, product_slug).id
    stmt = insert(CartAddDay).values(
        product_id=product_id, seller_id=seller_id, day=_today(), adds=1
    )
    session.execute(
        stmt.on_conflict_do_update(
            index_elements=["product_id", "seller_id", "day"],
            set_={"adds": CartAddDay.adds + 1},
        )
    )


def _rate(part: int, whole: int) -> float | None:
    return round(part / whole, 4) if whole else None


def seller_report(
    session: Session, seller_id: uuid.UUID, days: int, *, now: datetime | None = None
) -> SellerAnalytics:
    if days not in WINDOWS:
        raise AnalyticsWindowError()
    now = now or datetime.now(UTC)
    first_day = _today(now) - timedelta(days=days - 1)
    since = now - timedelta(days=days)

    listed = catalog_service.product_ids_sold_by(session, seller_id)
    lines = escrow_service.seller_sold_lines(session, seller_id, since)
    names = catalog_service.product_names(session, listed)  # id -> (slug, name)
    slug_of = {pid: slug for pid, (slug, _) in names.items()}
    stats: dict[str, dict[str, int]] = {}
    label: dict[str, str] = {slug: name for slug, name in names.values()}

    def row(slug: str) -> dict[str, int]:
        return stats.setdefault(
            slug, {"views": 0, "cart_adds": 0, "orders": 0, "units": 0, "revenue": 0, "returns": 0}
        )

    for slug in slug_of.values():
        row(slug)
    orders: dict[str, set[uuid.UUID]] = {}
    returned: dict[str, set[uuid.UUID]] = {}
    for line in lines:
        r = row(line.product_slug)
        label.setdefault(line.product_slug, line.name_en)
        r["units"] += line.quantity
        r["revenue"] += line.line_paisa
        orders.setdefault(line.product_slug, set()).add(line.order_id)
        if line.returned:
            returned.setdefault(line.product_slug, set()).add(line.order_id)
    for slug, ids in orders.items():
        stats[slug]["orders"] = len(ids)
        stats[slug]["returns"] = len(returned.get(slug, set()))

    product_ids = list(slug_of)
    for pid, views in session.execute(
        select(ProductViewDay.product_id, func.sum(ProductViewDay.views))
        .where(ProductViewDay.product_id.in_(product_ids), ProductViewDay.day >= first_day)
        .group_by(ProductViewDay.product_id)
    ):
        row(slug_of[pid])["views"] = int(views or 0)
    for pid, adds in session.execute(
        select(CartAddDay.product_id, func.sum(CartAddDay.adds))
        .where(
            CartAddDay.seller_id == seller_id,
            CartAddDay.product_id.in_(product_ids),
            CartAddDay.day >= first_day,
        )
        .group_by(CartAddDay.product_id)
    ):
        row(slug_of[pid])["cart_adds"] = int(adds or 0)

    def out(slug: str, name: str, s: dict[str, int]) -> ProductStats:
        return ProductStats(
            product_slug=slug,
            name=name,
            views=s["views"],
            cart_adds=s["cart_adds"],
            orders=s["orders"],
            units=s["units"],
            revenue_paisa=s["revenue"],
            conversion=_rate(s["orders"], s["views"]),
            return_rate=_rate(s["returns"], s["orders"]),
        )

    rows = sorted(
        (out(slug, label.get(slug, slug), s) for slug, s in stats.items()),
        key=lambda r: (-r.orders, -r.views, r.name),
    )
    total = {
        k: sum(s[k] for s in stats.values())
        for k in ("views", "cart_adds", "units", "revenue", "returns")
    }
    total["orders"] = len({o for ids in orders.values() for o in ids})
    total["returns"] = len({o for ids in returned.values() for o in ids})
    return SellerAnalytics(days=days, rows=rows, totals=out("", "", total))
