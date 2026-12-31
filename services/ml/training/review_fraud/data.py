"""Load the synthetic reviews and split them by posting time (AGENTS.md 9.1).

Time split, 70/15/15: the detector learns from earlier reviews and is judged on later ones, as
in use. Rings that start after the cut-off are new to it, as they would be.
"""

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from app.review_fraud import ReviewFacts
from training.common.seeds import SEED
from training.recommender.data import CatalogueItem, load_catalogue
from training.synthetic.reviews import Listing, RawReview, ReviewRules, generate, short_name

TRAIN, VALIDATION = 0.70, 0.15
DEFAULT_RULES = ReviewRules()


@dataclass(frozen=True)
class Split:
    facts: list[ReviewFacts]
    y: NDArray[np.int64]
    raw: list[RawReview]  # for breakdowns by kind; never model input


@dataclass(frozen=True)
class Dataset:
    train: Split
    validation: Split
    test: Split
    rules: ReviewRules


def facts_of(r: RawReview) -> ReviewFacts:
    return ReviewFacts(
        text=r.text,
        rating=r.rating,
        account_age_days=r.account_age_days,
        reviews_last_24h=r.reviews_last_24h,
        product_rating_mean=r.product_rating_mean,
        product_rating_count=r.product_rating_count,
        days_since_delivery=r.days_since_delivery,
        reviewer_reviews_before=r.reviewer_reviews_before,
        reviewer_reviews_same_seller=r.reviewer_reviews_same_seller,
        recent_texts=list(r.recent_texts),
    )


def listings(items: list[CatalogueItem]) -> list[Listing]:
    return [Listing(i.slug, i.category, i.seller, i.brand, short_name(i.title)) for i in items]


def _split(rows: list[RawReview]) -> Split:
    return Split([facts_of(r) for r in rows], np.array([int(r.fake) for r in rows]), rows)


def load(
    rules: ReviewRules = DEFAULT_RULES,
    seed: int = SEED,
    items: list[CatalogueItem] | None = None,
) -> Dataset:
    items = items if items is not None else load_catalogue(first=True)
    reviews, _ = generate(listings(items), rules, seed)
    a = int(len(reviews) * TRAIN)
    b = int(len(reviews) * (TRAIN + VALIDATION))
    return Dataset(_split(reviews[:a]), _split(reviews[a:b]), _split(reviews[b:]), rules)
