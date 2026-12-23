"""Verified-purchase reviews (R18, ADR 0014): only a buyer who received the product in a
completed order may review it, once; anyone may read published reviews."""

import uuid
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.catalog import service as catalog_service
from app.modules.catalog.fit import Fit
from app.modules.catalog.schemas import ImageResponse
from app.modules.escrow import service as escrow_service
from app.modules.media import service as media_service
from app.modules.reviews import ratings, repository
from app.modules.reviews.fraud import ReviewFlagCode as ReviewFlagCode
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
    SellerReplyOut,
    SellerReviewOut,
    SellerReviewPage,
)
from app.modules.users import service as users_service

MAX_PAGE = 20
POOR_STARS = 2  # the buyer was not happy with what came


class NotPurchasedError(DomainError):
    status_code = 403
    code = "review_not_purchased"
    title = "Only shoppers who received this product can review it"


class AlreadyReviewedError(ConflictError):
    code = "review_exists"
    title = "You have already reviewed this product. Edit your review instead."


class NoSizeError(DomainError):
    code = "review_without_size"
    title = "This product has no sizes, so there is no fit to tell"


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
    if full_name == users_service.DELETED_NAME:
        return full_name
    parts = (full_name or "").split()
    if not parts:
        return "Cartmandu shopper"
    return f"{parts[0]} {parts[-1][0].upper()}." if len(parts) > 1 else parts[0]


def _reply(review: Review, shops: dict[uuid.UUID, str]) -> SellerReplyOut | None:
    if not review.seller_reply or review.replied_at is None or review.seller_id is None:
        return None
    return SellerReplyOut(
        body=review.seller_reply,
        replied_at=review.replied_at,
        shop_name=shops.get(review.seller_id, "The seller"),
    )


def _shops(session: Session, reviews: Sequence[Review]) -> dict[uuid.UUID, str]:
    ids = list({r.seller_id for r in reviews if r.seller_id and r.seller_reply})
    return {k: v.business_name for k, v in users_service.get_seller_summaries(session, ids).items()}


def _out(
    review: Review, names: dict[uuid.UUID, str], shops: dict[uuid.UUID, str] | None = None
) -> ReviewOut:
    return ReviewOut(
        seller_reply=_reply(review, shops or {}),
        id=review.id,
        rating=review.rating,
        title=review.title or None,
        body=review.body,
        author_name=short_name(names.get(review.buyer_id)),
        helpful_count=review.helpful_count,
        photos=[ImageResponse(**p) for p in review.photos or []],
        created_at=review.created_at,
        edited_at=review.edited_at,
        status=review.status.value,
        size=review.size,
        fit=review.fit,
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
    shops = _shops(session, items)
    return ReviewPage(
        summary=summary(session, product.id),
        items=[_out(r, names, shops) for r in items],
        total=total,
        next_offset=offset + limit if offset + limit < total else None,
    )


def my_state(session: Session, slug: str, viewer: Viewer) -> MyReviewState:
    product = catalog_service.product_ref(session, slug)
    review = repository.by_buyer(session, product.id, viewer.id)
    purchase = escrow_service.latest_completed_purchase(session, viewer.id, product.offer_ids)
    names = users_service.full_names(session, [viewer.id])
    return MyReviewState(
        can_review=review is None and purchase is not None,
        size=(review and review.size) or (purchase and purchase.size),
        review=_out(review, names) if review else None,
        helpful_review_ids=repository.voted_ids(session, viewer.id, product.id),
    )


def create_review(session: Session, slug: str, viewer: Viewer, data: ReviewIn) -> ReviewOut:
    product = catalog_service.product_ref(session, slug)
    if repository.by_buyer(session, product.id, viewer.id) is not None:
        raise AlreadyReviewedError()
    purchase = escrow_service.latest_completed_purchase(session, viewer.id, product.offer_ids)
    if purchase is None:
        raise NotPurchasedError()
    if data.fit and purchase.size is None:
        raise NoSizeError()
    photos = media_service.attach(
        session, viewer.id, data.photo_ids, media_service.MediaPurpose.REVIEW, alt="Buyer's photo"
    )
    review = Review(
        product_id=product.id,
        buyer_id=viewer.id,
        rating=data.rating,
        title=data.title or None,
        body=data.body,
        seller_id=purchase.seller_id,
        delivered_at=purchase.delivered_at,
        photos=photos,
        size=purchase.size,
        fit=data.fit,
    )
    session.add(review)
    try:
        ratings.refresh(session, [product.id])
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


def _set_fit(session: Session, review: Review, fit: Fit | None) -> None:
    if fit and review.size is None:  # from before reviews kept the size
        slug, _ = catalog_service.product_names(session, [review.product_id])[review.product_id]
        product = catalog_service.product_ref(session, slug)
        purchase = escrow_service.latest_completed_purchase(
            session, review.buyer_id, product.offer_ids
        )
        if purchase is None or purchase.size is None:
            raise NoSizeError()
        review.size = purchase.size
    review.fit = fit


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
    if "fit" in fields:
        _set_fit(session, review, changes.fit)
    if changes.photo_ids is not None:
        photos = media_service.attach(
            session,
            viewer.id,
            changes.photo_ids,
            media_service.MediaPurpose.REVIEW,
            alt="Buyer's photo",
        )
        media_service.release(session, review.photos or [], photos)
        review.photos = photos
    if fields:
        review.edited_at = datetime.now(UTC)
        # Changed words are checked again (ADR 0019); an earlier admin decision no longer applies.
        review.fraud_checked_at = None
        review.moderated_at = None
    ratings.refresh(session, [review.product_id])
    session.commit()
    return _out(review, users_service.full_names(session, [viewer.id]))


def delete_review(session: Session, review_id: uuid.UUID, viewer: Viewer) -> None:
    review = _own(session, review_id, viewer)
    media_service.release(session, review.photos or [], [])
    session.delete(review)
    ratings.refresh(session, [review.product_id])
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


# --- Moderation (ADR 0019) -----------------------------------------------------------------


class NotHeldError(ConflictError):
    code = "review_not_held"
    title = "This review is no longer waiting for a decision"


@dataclass(frozen=True)
class HeldReview:
    id: uuid.UUID
    product_slug: str
    product_name: str
    author_name: str
    rating: int
    title: str | None
    body: str
    fraud_score: float | None
    flags: tuple[str, ...]
    created_at: datetime
    edited_at: datetime | None


def held_count(session: Session) -> int:
    return repository.held(session, limit=0, offset=0)[1]


def held_reviews(session: Session, *, limit: int, offset: int) -> tuple[list[HeldReview], int]:
    """Reviews the detector held, longest waiting first."""
    rows, total = repository.held(session, limit=limit, offset=offset)
    names = users_service.full_names(session, [r.buyer_id for r in rows])
    products = catalog_service.product_names(session, [r.product_id for r in rows])
    return [
        HeldReview(
            id=r.id,
            product_slug=products.get(r.product_id, ("", ""))[0],
            product_name=products.get(r.product_id, ("", ""))[1],
            author_name=short_name(names.get(r.buyer_id)),
            rating=r.rating,
            title=r.title,
            body=r.body,
            fraud_score=r.fraud_score,
            flags=tuple(r.fraud_flags or ()),
            created_at=r.created_at,
            edited_at=r.edited_at,
        )
        for r in rows
    ], total


def moderate(
    session: Session, review_id: uuid.UUID, decision: Literal["publish", "remove"], *, now: datetime
) -> Review:
    """An admin's decision on a held review: publish it, or remove it from the shop. The caller
    records it in the audit log and commits."""
    review = repository.get(session, review_id, lock=True)
    if review is None:
        raise ReviewNotFoundError()
    if review.status is not ReviewStatus.HELD:
        raise NotHeldError()
    review.status = ReviewStatus.PUBLISHED if decision == "publish" else ReviewStatus.HIDDEN
    review.moderated_at = now
    ratings.refresh(session, [review.product_id])
    return review


def export_for(session: Session, buyer_id: uuid.UUID) -> list[dict[str, object]]:
    """The buyer's own reviews, whatever their status, for the data export (M4)."""
    rows = repository.all_by_buyer(session, buyer_id)
    slugs = catalog_service.product_names(session, [r.product_id for r in rows])
    return [
        {
            "product": slugs.get(r.product_id, ("", ""))[0],
            "rating": r.rating,
            "title": r.title,
            "body": r.body,
            "status": r.status.value,
            "size": r.size,
            "fit": r.fit,
            "photos": [p.get("url") for p in r.photos or []],
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


# --- Seller replies and shop ratings (M5) ----------------------------------------------------


class NotYourReviewError(ReviewNotFoundError):
    pass


def seller_rating(session: Session, seller_id: uuid.UUID) -> tuple[int, float | None]:
    """Published reviews of purchases from this seller: count and average to one decimal."""
    count, total = repository.seller_totals(session, seller_id)
    return count, (round(total / count, 1) if count else None)


def poorly_rated(
    session: Session, seller_ids: Collection[uuid.UUID], *, since: datetime
) -> list[tuple[uuid.UUID, datetime]]:
    """Published reviews with 1 or 2 stars of what these sellers sold and delivered since then:
    whose order it was, and when it was delivered."""
    return repository.low_ratings(session, seller_ids, stars=POOR_STARS, since=since)


def seller_reviews(
    session: Session, seller_id: uuid.UUID, *, offset: int, limit: int = 20
) -> SellerReviewPage:
    rows, total = repository.for_seller(session, seller_id, limit=limit, offset=offset)
    names = users_service.full_names(session, list({r.buyer_id for r in rows}))
    products = catalog_service.product_names(session, list({r.product_id for r in rows}))
    shops = _shops(session, rows)
    items = [
        SellerReviewOut(
            **_out(r, names, shops).model_dump(),
            product_slug=products.get(r.product_id, ("", ""))[0],
            product_name=products.get(r.product_id, ("", ""))[1],
        )
        for r in rows
    ]
    return SellerReviewPage(
        items=items, total=total, next_offset=offset + limit if offset + limit < total else None
    )


def reply(session: Session, seller_id: uuid.UUID, review_id: uuid.UUID, body: str) -> ReviewOut:
    """Write or edit the seller's reply. Another seller's review is "not found"."""
    review = repository.get(session, review_id, lock=True)
    if (
        review is None
        or review.seller_id != seller_id
        or review.status is not ReviewStatus.PUBLISHED
    ):
        raise NotYourReviewError()
    review.seller_reply = body
    review.replied_at = datetime.now(UTC)
    session.commit()
    names = users_service.full_names(session, [review.buyer_id])
    return _out(review, names, _shops(session, [review]))
