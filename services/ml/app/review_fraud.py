"""The fake-review detector's features, scoring and flags, shared by training and the service so
the two cannot drift (AGENTS.md 9.2 to 9.4).

A review is scored from its words (TF-IDF) and from how it was posted (reviewer behaviour). One
logistic regression weighs both, so every flag comes straight from the model: a behaviour flag is
shown when that feature pushed the score up by at least FLAG_MIN_LOG_ODDS, and the wording flag
when the words did.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, Field
from scipy import sparse

MAX_RECENT = 50  # other recent reviews of the seller's products the API sends for comparison
FLAG_MIN_LOG_ODDS = 0.5
MAX_FLAGS = 3


class ReviewFacts(BaseModel):
    """What the API sends: the review and facts known when it was posted."""

    text: str = Field(min_length=1, max_length=2_200)  # headline and body
    rating: int = Field(ge=1, le=5)
    account_age_days: float = Field(ge=0)
    reviews_last_24h: int = Field(ge=0)  # by this reviewer, before this review
    product_rating_mean: float | None = Field(default=None, ge=1, le=5)  # published, before
    product_rating_count: int = Field(default=0, ge=0)
    # None when the delivery time is unknown (reviews older than the column): counted as typical.
    days_since_delivery: float | None = Field(default=None, ge=0)
    reviewer_reviews_before: int = Field(default=0, ge=0)
    reviewer_reviews_same_seller: int = Field(default=0, ge=0)
    recent_texts: list[str] = Field(default_factory=list, max_length=MAX_RECENT)


BEHAVIOUR = (
    "log_account_age",
    "reviews_last_24h",
    "rating_deviation",
    "max_similarity",
    "log_days_since_delivery",
    "seller_share",
    "extreme_rating",
    "log_length",
)

FlagCode = Literal[
    "new_account",
    "burst_posting",
    "rating_far_from_average",
    "duplicate_text",
    "right_after_delivery",
    "one_seller_reviewer",
    "wording_like_fakes",
]
FLAGS: dict[FlagCode, str] = {
    "new_account": "Account made shortly before the review",
    "burst_posting": "Several reviews from this account within a day",
    "rating_far_from_average": "Rating far from this product's average",
    "duplicate_text": "Very like another review of this seller's products",
    "right_after_delivery": "Written very soon after delivery",
    "one_seller_reviewer": "Reviews almost only this seller",
    "wording_like_fakes": "Wording like known fake reviews",
}
# Behaviour features that can raise a flag. A low value is the suspicious direction for account
# age and time since delivery, so their flag needs a negative value times a negative weight.
FLAG_OF: dict[str, FlagCode] = {
    "log_account_age": "new_account",
    "reviews_last_24h": "burst_posting",
    "rating_deviation": "rating_far_from_average",
    "max_similarity": "duplicate_text",
    "log_days_since_delivery": "right_after_delivery",
    "seller_share": "one_seller_reviewer",
}


def max_similarity(chars: Any, text: str, others: Sequence[str]) -> float:
    """Highest cosine similarity of character n-grams between `text` and any of `others`."""
    if not others:
        return 0.0
    m = chars.transform([text, *others])
    sims = (m[1:] @ m[0].T).toarray().ravel()  # rows are unit length: cosine
    return float(np.clip(sims.max(), 0.0, 1.0))


def behaviour_row(f: ReviewFacts, max_similarity: float) -> list[float]:
    enough = f.product_rating_mean is not None and f.product_rating_count >= 3
    deviation = abs(f.rating - f.product_rating_mean) if enough and f.product_rating_mean else 0.0
    share = (
        f.reviewer_reviews_same_seller / f.reviewer_reviews_before
        if f.reviewer_reviews_before >= 2
        else 0.0
    )
    return [
        float(np.log1p(f.account_age_days)),
        float(min(f.reviews_last_24h, 10)),
        float(deviation),
        float(max_similarity),
        float(np.log1p(f.days_since_delivery)) if f.days_since_delivery is not None else np.nan,
        float(share),
        1.0 if f.rating in (1, 5) else 0.0,
        float(np.log1p(len(f.text))),
    ]


@dataclass(frozen=True)
class Scored:
    score: float
    flagged: bool
    flags: list[FlagCode]


class ReviewFraudModel:
    """Fitted pieces, kept as plain arrays so the service needs no training code.

    - `words`: TF-IDF over words, the text features.
    - `chars`: TF-IDF over character n-grams, only to measure near-duplicate text.
    - `mean`, `scale`: standardisation of the behaviour features.
    - `text_coef`, `behaviour_coef`, `intercept`: the logistic regression.
    - `text_offset`: the average text log-odds on training reviews, so the wording's push is
      measured against a typical review, as behaviour is (its features are centred).
    - `threshold`: the score above which a review is held for an admin (tuned on validation).
    """

    def __init__(
        self,
        words: Any,
        chars: Any,
        mean: NDArray[np.float64],
        scale: NDArray[np.float64],
        text_coef: NDArray[np.float64],
        behaviour_coef: NDArray[np.float64],
        intercept: float,
        text_offset: float,
        threshold: float,
    ) -> None:
        self.words = words
        self.chars = chars
        self.mean = mean
        self.scale = scale
        self.text_coef = text_coef
        self.behaviour_coef = behaviour_coef
        self.intercept = intercept
        self.text_offset = text_offset
        self.threshold = threshold

    @property
    def _base(self) -> float:
        # The logistic regression's own intercept, plus what centring the text part took away.
        return self.intercept + self.text_offset

    def max_similarity(self, text: str, others: Sequence[str]) -> float:
        return max_similarity(self.chars, text, others)

    def parts(
        self, facts: Sequence[ReviewFacts]
    ) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
        """(text log-odds per review, behaviour log-odds per review and feature), each measured
        from a typical training review."""
        text = sparse.csr_matrix(self.words.transform([f.text for f in facts]))
        text_part = np.asarray(text @ self.text_coef).ravel() - self.text_offset
        rows = np.array(
            [behaviour_row(f, self.max_similarity(f.text, f.recent_texts)) for f in facts]
        )
        # An unknown value (NaN) sits at the training mean: it pushes neither way.
        z = np.nan_to_num((rows - self.mean) / self.scale, nan=0.0)
        return text_part, z * self.behaviour_coef

    def score(self, facts: Sequence[ReviewFacts]) -> NDArray[np.float64]:
        text_part, behaviour_part = self.parts(facts)
        logit = self._base + text_part + behaviour_part.sum(axis=1)
        result: NDArray[np.float64] = 1.0 / (1.0 + np.exp(-logit))
        return result

    def explain(self, facts: ReviewFacts) -> Scored:
        text_part, behaviour_part = self.parts([facts])
        logit = self._base + text_part[0] + behaviour_part[0].sum()
        score = float(1.0 / (1.0 + np.exp(-logit)))
        pushes: list[tuple[float, FlagCode]] = [
            (float(behaviour_part[0][i]), FLAG_OF[name])
            for i, name in enumerate(BEHAVIOUR)
            if name in FLAG_OF
        ]
        pushes.append((float(text_part[0]), "wording_like_fakes"))
        flagged = score >= self.threshold
        # Flags explain a held review; below the threshold there is nothing to explain.
        flags = [c for push, c in sorted(pushes, reverse=True) if push >= FLAG_MIN_LOG_ODDS]
        return Scored(score, flagged, flags[:MAX_FLAGS] if flagged else [])
