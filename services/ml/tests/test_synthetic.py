from collections import defaultdict

import numpy as np

from training.cod_risk.data import TRAIN, VALIDATION, features_of, load
from training.synthetic.cod_orders import Rules, generate

SMALL = Rules(buyers=800, orders=4_000)


def test_same_seed_same_orders_other_seed_differs() -> None:
    assert generate(SMALL, seed=7) == generate(SMALL, seed=7)
    assert generate(SMALL, seed=7) != generate(SMALL, seed=8)


def test_orders_are_in_time_order() -> None:
    days = [o.day for o in generate(SMALL)]
    assert days == sorted(days)


def test_history_counts_only_earlier_orders_of_the_same_buyer() -> None:
    """No leakage: a "prior" count is what the API would know at checkout."""
    seen: dict[int, list[bool]] = defaultdict(list)
    for o in generate(SMALL):
        past = seen[o.buyer]
        assert o.prior_failed == sum(past)
        assert o.prior_completed == len(past) - sum(past)
        past.append(o.risky)


def test_guests_have_no_account_age_and_no_verified_phone() -> None:
    guests = [o for o in generate(SMALL) if o.is_guest]
    assert guests
    assert all(o.account_age_days == 0 and not o.phone_verified for o in guests)


def test_the_written_rules_move_the_outcome_the_way_they_say() -> None:
    orders = generate(Rules(buyers=3_000, orders=15_000))

    def rate(keep: object) -> float:
        return float(np.mean([o.risky for o in orders if keep(o)]))  # type: ignore[operator]

    assert rate(lambda o: o.is_guest) > rate(lambda o: not o.is_guest)
    assert rate(lambda o: o.prior_failed > 0) > rate(lambda o: o.prior_failed == 0)
    assert rate(lambda o: o.zone == "hill") > rate(lambda o: o.zone == "local")
    assert 0.08 < rate(lambda o: True) < 0.35


def test_split_is_70_15_15_by_time() -> None:
    orders = generate(SMALL)
    data = load(SMALL)
    n = len(orders)
    a, b = int(n * TRAIN), int(n * (TRAIN + VALIDATION))
    assert (len(data.train.y), len(data.validation.y), len(data.test.y)) == (a, b - a, n - b)
    # The test split is the last months, not a random sample.
    assert data.test_features[0] == features_of(orders[b])
    assert data.test.y.tolist() == [int(o.risky) for o in orders[b:]]
