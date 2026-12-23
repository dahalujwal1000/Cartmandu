import uuid
from collections.abc import Collection, Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, CursorResult, delete, func, select, update
from sqlalchemy.orm import Session

from app.core.db import for_update
from app.modules.reviews.models import Review, ReviewStatus, ReviewVote


def published(product_id: uuid.UUID) -> ColumnElement[bool]:
    return (Review.product_id == product_id) & (Review.status == ReviewStatus.PUBLISHED)


def star_counts(session: Session, product_id: uuid.UUID) -> dict[int, int]:
    rows = session.execute(
        select(Review.rating, func.count()).where(published(product_id)).group_by(Review.rating)
    ).all()
    return {int(rating): int(count) for rating, count in rows}


def page(
    session: Session,
    product_id: uuid.UUID,
    *,
    sort: str,
    rating: int | None,
    limit: int,
    offset: int,
) -> tuple[Sequence[Review], int]:
    where = published(product_id)
    if rating is not None:
        where = where & (Review.rating == rating)
    order = (
        (Review.helpful_count.desc(), Review.created_at.desc(), Review.id)
        if sort == "helpful"
        else (Review.created_at.desc(), Review.id)
    )
    total = session.scalar(select(func.count()).select_from(Review).where(where)) or 0
    items = session.scalars(
        select(Review).where(where).order_by(*order).limit(limit).offset(offset)
    )
    return items.all(), total


def by_buyer(session: Session, product_id: uuid.UUID, buyer_id: uuid.UUID) -> Review | None:
    return session.scalar(
        select(Review).where(Review.product_id == product_id, Review.buyer_id == buyer_id)
    )


def get(session: Session, review_id: uuid.UUID, *, lock: bool = False) -> Review | None:
    query = select(Review).where(Review.id == review_id)
    return session.scalar(for_update(query) if lock else query)


def voted_ids(session: Session, user_id: uuid.UUID, product_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        session.scalars(
            select(ReviewVote.review_id)
            .join(Review, Review.id == ReviewVote.review_id)
            .where(ReviewVote.user_id == user_id, Review.product_id == product_id)
        )
    )


def has_vote(session: Session, review_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    found = session.scalar(
        select(ReviewVote.id).where(
            ReviewVote.review_id == review_id, ReviewVote.user_id == user_id
        )
    )
    return found is not None


def add_vote(session: Session, review_id: uuid.UUID, user_id: uuid.UUID) -> None:
    session.add(ReviewVote(review_id=review_id, user_id=user_id))
    session.execute(
        update(Review)
        .where(Review.id == review_id)
        .values(helpful_count=Review.helpful_count + 1)
        .execution_options(synchronize_session="fetch")
    )


def remove_vote(session: Session, review_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    result = session.execute(
        delete(ReviewVote).where(ReviewVote.review_id == review_id, ReviewVote.user_id == user_id)
    )
    gone = result.rowcount if isinstance(result, CursorResult) else 0
    if gone:
        session.execute(
            update(Review)
            .where(Review.id == review_id)
            .values(helpful_count=Review.helpful_count - 1)
            .execution_options(synchronize_session="fetch")
        )
    return bool(gone)


def unchecked(session: Session, limit: int) -> Sequence[Review]:
    """Reviews waiting for the fake-review detector, oldest first. SKIP LOCKED lets two API
    workers check at the same time without taking the same review."""
    return session.scalars(
        for_update(
            select(Review)
            .where(Review.fraud_checked_at.is_(None), Review.status != ReviewStatus.HIDDEN)
            .order_by(Review.created_at, Review.id)
            .limit(limit),
            skip_locked=True,
        )
    ).all()


def buyer_history(
    session: Session, buyer_id: uuid.UUID, before: datetime, exclude: uuid.UUID
) -> list[tuple[datetime, uuid.UUID | None]]:
    """(posted at, seller) of the buyer's earlier reviews."""
    rows = session.execute(
        select(Review.created_at, Review.seller_id).where(
            Review.buyer_id == buyer_id, Review.created_at < before, Review.id != exclude
        )
    ).all()
    return [(at, seller) for at, seller in rows]


def ratings_before(
    session: Session, product_id: uuid.UUID, before: datetime, exclude: uuid.UUID
) -> tuple[float | None, int]:
    """Average and count of the product's published ratings posted before `before`."""
    mean, count = session.execute(
        select(func.avg(Review.rating), func.count()).where(
            published(product_id), Review.created_at < before, Review.id != exclude
        )
    ).one()
    return (float(mean) if mean is not None else None), int(count)


def seller_texts(
    session: Session, seller_id: uuid.UUID, before: datetime, exclude: uuid.UUID, limit: int
) -> list[str]:
    """Newest earlier reviews of this seller's products, any status, as the detector reads them."""
    rows = session.execute(
        select(Review.title, Review.body)
        .where(Review.seller_id == seller_id, Review.created_at < before, Review.id != exclude)
        .order_by(Review.created_at.desc())
        .limit(limit)
    ).all()
    return [detector_text(title, body) for title, body in rows]


def detector_text(title: str | None, body: str) -> str:
    return f"{title}. {body}" if title else body


def held(session: Session, *, limit: int, offset: int) -> tuple[Sequence[Review], int]:
    where = Review.status == ReviewStatus.HELD
    total = session.scalar(select(func.count()).select_from(Review).where(where)) or 0
    items = session.scalars(
        select(Review)
        .where(where)
        .order_by(Review.created_at, Review.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return items, total


def all_by_buyer(session: Session, buyer_id: uuid.UUID) -> Sequence[Review]:
    return session.scalars(
        select(Review).where(Review.buyer_id == buyer_id).order_by(Review.created_at)
    ).all()


def seller_totals(session: Session, seller_id: uuid.UUID) -> tuple[int, int]:
    count, total = session.execute(
        select(func.count(), func.coalesce(func.sum(Review.rating), 0)).where(
            Review.seller_id == seller_id, Review.status == ReviewStatus.PUBLISHED
        )
    ).one()
    return int(count), int(total)


def low_ratings(
    session: Session, seller_ids: Collection[uuid.UUID], *, stars: int, since: datetime
) -> list[tuple[uuid.UUID, datetime]]:
    rows = session.execute(
        select(Review.buyer_id, Review.delivered_at).where(
            Review.seller_id.in_(seller_ids),
            Review.status == ReviewStatus.PUBLISHED,
            Review.rating <= stars,
            Review.delivered_at >= since,
        )
    )
    return [(buyer_id, delivered_at) for buyer_id, delivered_at in rows if delivered_at]


def for_seller(
    session: Session, seller_id: uuid.UUID, *, limit: int, offset: int
) -> tuple[Sequence[Review], int]:
    where = (Review.seller_id == seller_id) & (Review.status == ReviewStatus.PUBLISHED)
    total = session.scalar(select(func.count()).select_from(Review).where(where)) or 0
    rows = session.scalars(
        select(Review)
        .where(where)
        .order_by(Review.created_at.desc(), Review.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return rows, int(total)
