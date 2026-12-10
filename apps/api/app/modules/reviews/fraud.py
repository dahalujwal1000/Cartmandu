"""Fake-review check (AGENTS.md 9.2 and 9.5, ADR 0019): published first, checked afterwards.

A new or edited review is listed straight away. A background job (every REVIEW_CHECK_SECONDS in
the API, or once with `make check-reviews`) sends each unchecked review to the ML detector with
the facts known when it was posted. A flagged review is held (not listed) for an admin; anything
else stays published. If the detector is off, slow or answers oddly, the review stays published
and unchecked, and the next round tries again: a review is never blocked by the ML service.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, get_args

from sqlalchemy.orm import Session

from app.core import ml
from app.core.config import get_settings
from app.modules.reviews import ratings, repository
from app.modules.reviews.models import Review, ReviewStatus
from app.modules.users import service as users_service

log = logging.getLogger(__name__)
BATCH = 50
RECENT_TEXTS = 50  # services/ml/app/review_fraud.py MAX_RECENT

# Flag codes the detector may send (services/ml/app/review_fraud.py FLAGS). Anything else is
# dropped, so the web app only ever gets codes it has wording for.
ReviewFlagCode = Literal[
    "new_account",
    "burst_posting",
    "rating_far_from_average",
    "duplicate_text",
    "right_after_delivery",
    "one_seller_reviewer",
    "wording_like_fakes",
]
FLAG_CODES: frozenset[str] = frozenset(get_args(ReviewFlagCode))


@dataclass
class CheckReport:
    checked: int = 0
    held: int = 0
    unavailable: int = 0  # left published and unchecked, for the next round


def facts(session: Session, review: Review) -> dict[str, object]:
    """What the detector is told: the review and facts known when it was posted."""
    posted = review.created_at if review.edited_at is None else review.edited_at
    joined = users_service.joined_at(session, review.buyer_id)
    history = repository.buyer_history(session, review.buyer_id, posted, review.id)
    mean, count = repository.ratings_before(session, review.product_id, posted, review.id)
    delivered = review.delivered_at
    texts = (
        repository.seller_texts(session, review.seller_id, posted, review.id, RECENT_TEXTS)
        if review.seller_id is not None
        else []
    )
    return {
        "text": repository.detector_text(review.title, review.body),
        "rating": review.rating,
        "account_age_days": _days(posted - joined) if joined else 0.0,
        "reviews_last_24h": sum(1 for at, _ in history if posted - at < timedelta(days=1)),
        "product_rating_mean": round(mean, 3) if mean is not None else None,
        "product_rating_count": count,
        "days_since_delivery": _days(posted - delivered) if delivered else None,
        "reviewer_reviews_before": len(history),
        "reviewer_reviews_same_seller": sum(
            1 for _, s in history if review.seller_id is not None and s == review.seller_id
        ),
        "recent_texts": texts,
    }


def _days(gap: timedelta) -> float:
    return max(0.0, round(gap.total_seconds() / 86_400, 4))


def _ask(payload: dict[str, object]) -> tuple[float, bool, list[str], str]:
    body = ml.post_json("/v1/review-fraud", payload, timeout_ms=get_settings().ml_review_timeout_ms)
    score = float(body["score"])
    if not 0.0 <= score <= 1.0:
        raise ValueError(f"score {score} out of range")
    flagged = body["flagged"]
    if not isinstance(flagged, bool):
        raise ValueError("flagged is not true or false")
    flags = [str(f["code"]) for f in body["flags"] if str(f["code"]) in FLAG_CODES][:3]
    return score, flagged, flags, str(body["model_version"])[:80]


def check_pending(session: Session, *, now: datetime, limit: int = BATCH) -> CheckReport:
    report = CheckReport()
    changed: set[uuid.UUID] = set()  # products whose published reviews changed
    for review in repository.unchecked(session, limit):
        try:
            score, flagged, flags, version = _ask(facts(session, review))
        except ml.MlUnavailable as exc:
            report.unavailable += 1
            review.fraud_attempts += 1
            log.warning("Review check unavailable (%s); the review stays published", exc)
            break  # the service is down: stop this round, the rest wait for the next
        except (KeyError, TypeError, ValueError) as exc:
            report.unavailable += 1
            review.fraud_attempts += 1
            log.warning("Review check answer not understood (%s); the review stays published", exc)
            continue
        review.fraud_score = score
        review.fraud_flags = flags
        review.fraud_model = version
        review.fraud_checked_at = now
        report.checked += 1
        if flagged and review.status is ReviewStatus.PUBLISHED:
            review.status = ReviewStatus.HELD
            report.held += 1
            changed.add(review.product_id)
        elif not flagged and review.status is ReviewStatus.HELD and review.moderated_at is None:
            review.status = ReviewStatus.PUBLISHED  # held by an earlier check, edited since
            changed.add(review.product_id)
    ratings.refresh(session, changed)
    session.commit()
    return report
