"""Verified-purchase reviews (R18, ADR 0014): only a buyer who received the product in a
completed order may review it, once; anyone may read published reviews."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.catalog import service as catalog_service
from app.modules.escrow import service as escrow_service
from app.modules.reviews import repository
from app.modules.reviews.models import Review, ReviewStatus
from app.modules.reviews.schemas import (
    HelpfulOut,
    MyReviewState,
    RatingSummary,
    ReviewChanges,
    ReviewIn,
    ReviewOut,
    ReviewPage,
    ReviewSort,
)
from app.modules.users import service as users_service

MAX_PAGE = 20


class NotPurchasedError(DomainError):
    status_code = 403
    code = "review_not_purchased"
    title = "Only shoppers who received this product can review it"


class AlreadyReviewedError(ConflictError):
    code = "review_exists"
    title = "You have already reviewed this product. Edit your review instead."


class ReviewNotFoundError(NotFoundError):
    code = "review_not_found"
    title = "Review not found"


class OwnReviewVoteError(DomainError):
    status_code = 403
    code = "review_own_vote"
    title = "You cannot mark your own review as helpful"


@dataclass(frozen=True)
class Viewer:
    id: uuid.UUID


def short_name(full_name: str | None) -> str:
    """ "Maya Gurung" -> "Maya G.": enough to feel personal, not enough to find someone."""
    parts = (full_name or "").split()
    if not parts:
        return "Cartmandu shopper"
    return f"{parts[0]} {parts[-1][0].upper()}." if len(parts) > 1 else parts[0]


def _out(review: Review, names: dict[uuid.UUID, str]) -> ReviewOut:
    return ReviewOut(
        id=review.id,
        rating=review.rating,
        title=review.title or None,
        body=review.body,
        author_name=short_name(names.get(review.buyer_id)),
        helpful_count=review.helpful_count,
        created_at=review.created_at,
        edited_at=review.edited_at,
    )


def summary(session: Session, product_id: uuid.UUID) -> RatingSummary:
    counts = repository.star_counts(session, product_id)
    stars = [counts.get(star, 0) for star in range(1, 6)]
    total = sum(stars)
    average = (
        round(sum(star * n for star, n in zip(range(1, 6), stars, strict=True)) / total, 1)
        if total
        else None
    )
    return RatingSummary(count=total, average=average, stars=stars)


def list_reviews(
    session: Session,
    slug: str,
    *,
    sort: ReviewSort,
    rating: int | None,
    limit: int,
    offset: int,
) -> ReviewPage:
    product = catalog_service.product_ref(session, slug)
    items, total = repository.page(
        session, product.id, sort=sort.value, rating=rating, limit=limit, offset=offset
    )
    names = users_service.full_names(session, [r.buyer_id for r in items])
    return ReviewPage(
        summary=summary(session, product.id),
        items=[_out(r, names) for r in items],
        total=total,
        next_offset=offset + limit if offset + limit < total else None,
    )


def my_state(session: Session, slug: str, viewer: Viewer) -> MyReviewState:
    product = catalog_service.product_ref(session, slug)
    review = repository.by_buyer(session, product.id, viewer.id)
    can_review = review is None and escrow_service.has_completed_purchase(
        session, viewer.id, product.offer_ids
    )
    names = users_service.full_names(session, [viewer.id])
    return MyReviewState(
        can_review=can_review,
        review=_out(review, names) if review else None,
        helpful_review_ids=repository.voted_ids(session, viewer.id, product.id),
    )


def create_review(session: Session, slug: str, viewer: Viewer, data: ReviewIn) -> ReviewOut:
    product = catalog_service.product_ref(session, slug)
    if repository.by_buyer(session, product.id, viewer.id) is not None:
        raise AlreadyReviewedError()
    if not escrow_service.has_completed_purchase(session, viewer.id, product.offer_ids):
        raise NotPurchasedError()
    review = Review(
        product_id=product.id,
        buyer_id=viewer.id,
        rating=data.rating,
        title=data.title or None,
        body=data.body,
    )
    session.add(review)
    try:
        session.commit()
    except IntegrityError as exc:  # the same buyer posting twice at once
        session.rollback()
        raise AlreadyReviewedError() from exc
    session.refresh(review)
    return _out(review, users_service.full_names(session, [viewer.id]))


def _own(session: Session, review_id: uuid.UUID, viewer: Viewer) -> Review:
    review = repository.get(session, review_id, lock=True)
    # Someone else's review answers 404, as if it did not exist (object-level check).
    if review is None or review.buyer_id != viewer.id:
        raise ReviewNotFoundError()
    return review


def update_review(
    session: Session, review_id: uuid.UUID, viewer: Viewer, changes: ReviewChanges
) -> ReviewOut:
    review = _own(session, review_id, viewer)
    fields = changes.model_dump(exclude_unset=True)
    if "rating" in fields and fields["rating"] is not None:
        review.rating = fields["rating"]
    if "title" in fields:
        review.title = fields["title"] or None
    if "body" in fields and fields["body"] is not None:
        review.body = fields["body"]
    if fields:
        review.edited_at = datetime.now(UTC)
    session.commit()
    return _out(review, users_service.full_names(session, [viewer.id]))


def delete_review(session: Session, review_id: uuid.UUID, viewer: Viewer) -> None:
    session.delete(_own(session, review_id, viewer))
    session.commit()


def _votable(session: Session, review_id: uuid.UUID, viewer: Viewer) -> Review:
    review = repository.get(session, review_id, lock=True)
    if review is None or review.status is not ReviewStatus.PUBLISHED:
        raise ReviewNotFoundError()
    if review.buyer_id == viewer.id:
        raise OwnReviewVoteError()
    return review


def mark_helpful(session: Session, review_id: uuid.UUID, viewer: Viewer) -> HelpfulOut:
    review = _votable(session, review_id, viewer)
    if not repository.has_vote(session, review_id, viewer.id):
        repository.add_vote(session, review_id, viewer.id)
    session.commit()
    session.refresh(review)
    return HelpfulOut(helpful_count=review.helpful_count, voted=True)


def unmark_helpful(session: Session, review_id: uuid.UUID, viewer: Viewer) -> HelpfulOut:
    review = _votable(session, review_id, viewer)
    repository.remove_vote(session, review_id, viewer.id)
    session.commit()
    session.refresh(review)
    return HelpfulOut(helpful_count=review.helpful_count, voted=False)
