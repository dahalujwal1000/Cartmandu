"""Load the synthetic COD orders and split them by order time (AGENTS.md 9.1).

Time split, 70/15/15: the model is trained on the first months and judged on later ones, as it
would be in use. A random row split would let a buyer's later orders teach the model about their
earlier ones.
"""

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from app.cod_risk import CodRiskFeatures, to_row
from training.common.seeds import SEED
from training.synthetic.cod_orders import CodOrder, Rules, generate

TRAIN, VALIDATION = 0.70, 0.15
DEFAULT_RULES = Rules()


@dataclass(frozen=True)
class Split:
    x: NDArray[np.float64]
    y: NDArray[np.int64]


@dataclass(frozen=True)
class Dataset:
    train: Split
    validation: Split
    test: Split
    rules: Rules
    test_features: list[CodRiskFeatures]  # the test rows as the API would send them


def features_of(order: CodOrder) -> CodRiskFeatures:
    return CodRiskFeatures(
        order_value_paisa=order.order_value_paisa,
        item_count=order.item_count,
        zone=order.zone,  # validated by pydantic
        account_age_days=order.account_age_days,
        is_guest=order.is_guest,
        phone_verified=order.phone_verified,
        prior_completed=order.prior_completed,
        prior_failed=order.prior_failed,
        address_flags=order.address_flags,
        night_order=order.night_order,
    )


def _split(orders: list[CodOrder]) -> Split:
    x = np.array([to_row(features_of(o)) for o in orders], dtype=np.float64)
    y = np.array([int(o.risky) for o in orders], dtype=np.int64)
    return Split(x, y)


def load(rules: Rules = DEFAULT_RULES, seed: int = SEED) -> Dataset:
    orders = generate(rules, seed)  # already in time order
    n = len(orders)
    a, b = int(n * TRAIN), int(n * (TRAIN + VALIDATION))
    test = orders[b:]
    return Dataset(
        _split(orders[:a]), _split(orders[a:b]), _split(test), rules, [features_of(o) for o in test]
    )
