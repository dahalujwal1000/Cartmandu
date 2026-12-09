import uuid
from collections.abc import Sequence

from sqlalchemy import ColumnElement, CursorResult, delete, func, select, update
from sqlalchemy.orm import Session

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
    return session.scalar(query.with_for_update() if lock else query)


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
