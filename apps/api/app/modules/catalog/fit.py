"""How the sizes of a product fit, from what buyers said in their reviews."""

import enum
from collections.abc import Mapping
from typing import Literal

from pydantic import BaseModel, Field

FIT_ANSWERS = 3  # fewer say more about the buyers than about the product


class Fit(enum.StrEnum):
    SMALL = "small"
    RIGHT = "right"
    LARGE = "large"


class FitSummary(BaseModel):
    verdict: Literal["small", "right", "large", "mixed"] = Field(
        description="What more than half of them say; `mixed` when no answer has that many"
    )
    small: int
    right: int
    large: int


def summary(counts: Mapping[str, int]) -> FitSummary | None:
    """None until enough buyers have said."""
    answers = {fit: counts.get(fit, 0) for fit in Fit}
    total = sum(answers.values())
    if total < FIT_ANSWERS:
        return None
    most = max(answers, key=lambda fit: answers[fit])
    return FitSummary(
        verdict=most.value if answers[most] * 2 > total else "mixed",
        small=answers[Fit.SMALL],
        right=answers[Fit.RIGHT],
        large=answers[Fit.LARGE],
    )
