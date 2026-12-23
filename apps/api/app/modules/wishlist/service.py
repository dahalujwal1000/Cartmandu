"""Wishlist and its alerts (M6).

The alert job runs hourly in the API's job thread. A price-drop alert needs the lowest landed
price to fall at least `wishlist_drop_percent` below the price last told to the shopper (or the
price when saved), and to be lower than a week ago, so a price raised and lowered again within
seven days never looks like a discount. A back-in-stock alert fires once each time a product
the job saw with no stock gets stock again.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import for_update
from app.core.errors import ConflictError
from app.modules.catalog import service as catalog_service
from app.modules.notifications import service as notifications_service
from app.modules.wishlist.models import WishlistItem
from app.modules.wishlist.schemas import WishlistItemOut, WishlistOut

MAX_ITEMS = 200


class WishlistFullError(ConflictError):
    code = "wishlist_full"
    title = "Your wishlist is full"


def _items(session: Session, user_id: uuid.UUID) -> list[WishlistItem]:
    return list(
        session.scalars(
            select(WishlistItem)
            .where(WishlistItem.user_id == user_id)
            .order_by(WishlistItem.created_at.desc(), WishlistItem.id)
        )
    )


def get(session: Session, user_id: uuid.UUID) -> WishlistOut:
    items = _items(session, user_id)
    cards = catalog_service.summaries_by_ids(session, [i.product_id for i in items])
    return WishlistOut(
        items=[
            WishlistItemOut(
                product=cards[i.product_id],
                saved_at=i.created_at,
                price_at_add_paisa=i.price_at_add_paisa,
                wants_stock_alert=i.wants_stock_alert,
            )
            for i in items
            if i.product_id in cards  # a deleted product drops out
        ],
        limit=MAX_ITEMS,
    )


def add(session: Session, user_id: uuid.UUID, slug: str) -> WishlistOut:
    """Save a product. Saving it again changes nothing."""
    product = catalog_service.product_ref(session, slug)
    count = session.scalar(
        select(func.count()).select_from(WishlistItem).where(WishlistItem.user_id == user_id)
    )
    watch = catalog_service.price_watch(session, [product.id], now=datetime.now(UTC))[product.id]
    if (count or 0) >= MAX_ITEMS:
        saved = session.scalar(
            select(WishlistItem.id).where(
                WishlistItem.user_id == user_id, WishlistItem.product_id == product.id
            )
        )
        if saved is None:
            raise WishlistFullError()
    session.execute(
        insert(WishlistItem)
        .values(
            id=uuid.uuid4(),
            user_id=user_id,
            product_id=product.id,
            price_at_add_paisa=watch.best_landed_paisa,
            notified_price_paisa=watch.best_landed_paisa,
            seen_out_of_stock=not watch.in_stock,
        )
        .on_conflict_do_nothing(index_elements=["user_id", "product_id"])
    )
    session.commit()
    return get(session, user_id)


def remove(session: Session, user_id: uuid.UUID, slug: str) -> WishlistOut:
    product = catalog_service.product_ref(session, slug)
    session.execute(
        delete(WishlistItem).where(
            WishlistItem.user_id == user_id, WishlistItem.product_id == product.id
        )
    )
    session.commit()
    return get(session, user_id)


def set_stock_alert(session: Session, user_id: uuid.UUID, slug: str, wanted: bool) -> WishlistOut:
    product = catalog_service.product_ref(session, slug)
    item = session.scalar(
        select(WishlistItem).where(
            WishlistItem.user_id == user_id, WishlistItem.product_id == product.id
        )
    )
    if item is not None:
        item.wants_stock_alert = wanted
        session.commit()
    return get(session, user_id)


def export_for(session: Session, user_id: uuid.UUID) -> list[dict[str, object]]:
    return [
        {"product": i.product.slug, "saved_at": i.saved_at.isoformat()}
        for i in get(session, user_id).items
    ]


@dataclass
class AlertRun:
    price_drops: int = 0
    back_in_stock: int = 0
    removed: int = 0


def check_alerts(session: Session, *, now: datetime) -> AlertRun:
    run = AlertRun()
    items = list(session.scalars(for_update(select(WishlistItem), skip_locked=True)))
    watches = catalog_service.price_watch(session, list({i.product_id for i in items}), now=now)
    factor = 1 - get_settings().wishlist_drop_percent / 100
    for item in items:
        watch = watches.get(item.product_id)
        if watch is None:  # the product was deleted
            session.delete(item)
            run.removed += 1
            continue
        price = watch.best_landed_paisa
        told = item.notified_price_paisa
        if price is not None and told is None:
            item.notified_price_paisa = price  # first price seen since saving
        elif (
            price is not None
            and told is not None
            and price <= told * factor
            and (watch.landed_week_ago_paisa is None or price < watch.landed_week_ago_paisa)
        ):
            notifications_service.product_alert(
                session,
                item.user_id,
                "price_drop",
                slug=watch.slug,
                name=watch.name,
                price_paisa=price,
            )
            item.notified_price_paisa = price
            run.price_drops += 1
        if not watch.in_stock:
            item.seen_out_of_stock = True
        elif item.seen_out_of_stock:
            item.seen_out_of_stock = False
            if item.wants_stock_alert:
                notifications_service.product_alert(
                    session,
                    item.user_id,
                    "back_in_stock",
                    slug=watch.slug,
                    name=watch.name,
                    price_paisa=price,
                )
                run.back_in_stock += 1
    session.commit()
    return run


def delete_for_user(session: Session, user_id: uuid.UUID) -> None:
    """Account deletion (M4). Does not commit."""
    session.execute(delete(WishlistItem).where(WishlistItem.user_id == user_id))
