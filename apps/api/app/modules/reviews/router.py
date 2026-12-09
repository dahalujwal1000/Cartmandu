"""Reviews: public reading, buyer-only writing and helpful votes. HTTP only."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import DbSession
from app.modules.auth.dependencies import require_roles
from app.modules.reviews import service
from app.modules.reviews.schemas import (
    HelpfulOut,
    MyReviewState,
    ReviewChanges,
    ReviewIn,
    ReviewOut,
    ReviewPage,
    ReviewSort,
)
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["reviews"])
Buyer = Annotated[User, Depends(require_roles(UserRole.BUYER))]


def _viewer(user: User) -> service.Viewer:
    return service.Viewer(id=user.id)


@router.get("/products/{slug}/reviews", summary="Published reviews and the rating summary")
def list_reviews(
    slug: str,
    session: DbSession,
    sort: ReviewSort = ReviewSort.HELPFUL,
    rating: Annotated[int | None, Query(ge=1, le=5, description="Only this many stars")] = None,
    limit: Annotated[int, Query(ge=1, le=service.MAX_PAGE)] = 10,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ReviewPage:
    return service.list_reviews(session, slug, sort=sort, rating=rating, limit=limit, offset=offset)


@router.get(
    "/products/{slug}/reviews/mine",
    summary="Whether the buyer may review, their own review and the reviews they found helpful",
)
def my_review(slug: str, session: DbSession, user: Buyer) -> MyReviewState:
    return service.my_state(session, slug, _viewer(user))


@router.post(
    "/products/{slug}/reviews",
    status_code=status.HTTP_201_CREATED,
    summary="Review a product received in a completed order (once)",
)
def create_review(slug: str, payload: ReviewIn, session: DbSession, user: Buyer) -> ReviewOut:
    return service.create_review(session, slug, _viewer(user), payload)


@router.patch("/reviews/{review_id}", summary="Edit your own review")
def update_review(
    review_id: uuid.UUID, payload: ReviewChanges, session: DbSession, user: Buyer
) -> ReviewOut:
    return service.update_review(session, review_id, _viewer(user), payload)


@router.delete(
    "/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete your review"
)
def delete_review(review_id: uuid.UUID, session: DbSession, user: Buyer) -> None:
    service.delete_review(session, review_id, _viewer(user))


@router.put("/reviews/{review_id}/helpful", summary="Mark a review as helpful")
def mark_helpful(review_id: uuid.UUID, session: DbSession, user: Buyer) -> HelpfulOut:
    return service.mark_helpful(session, review_id, _viewer(user))


@router.delete("/reviews/{review_id}/helpful", summary="Take back a helpful vote")
def unmark_helpful(review_id: uuid.UUID, session: DbSession, user: Buyer) -> HelpfulOut:
    return service.unmark_helpful(session, review_id, _viewer(user))
