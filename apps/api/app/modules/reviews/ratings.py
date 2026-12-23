"""Keep each product's rating count, total and fit in step with its published reviews (M3).

Product lists sort and filter by rating without reading the reviews table, so every change to
what is published (a new, edited, held, restored, removed or deleted review) calls `refresh`
before the caller commits.
"""

import uuid
from collections.abc import Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.catalog import service as catalog_service
from app.modules.reviews.models import Review
from app.modules.reviews.repository import published


def refresh(session: Session, product_ids: Iterable[uuid.UUID]) -> None:
    session.flush()
    for product_id in set(product_ids):
        count, total = session.execute(
            select(func.count(), func.coalesce(func.sum(Review.rating), 0)).where(
                published(product_id)
            )
        ).one()
        fits = session.execute(
            select(Review.fit, func.count())
            .where(published(product_id), Review.fit.is_not(None))
            .group_by(Review.fit)
        ).all()
        catalog_service.set_rating(
            session,
            product_id,
            count=int(count),
            total=int(total),
            fits={fit.value: int(answers) for fit, answers in fits if fit},
        )
