"""Nepal's locations and the delivery estimate rule (ADR 0005)."""

import json
from itertools import pairwise
from pathlib import Path

import pytest

from app.modules.checkout.locations import (
    DISTRICT_PROVINCE,
    PROVINCES,
    ZONE_RULES,
    Zone,
    canonical_district,
    estimate,
    zone_between,
)


def test_seven_provinces_and_seventy_seven_districts() -> None:
    assert len(PROVINCES) == 7
    assert len(DISTRICT_PROVINCE) == 77
    assert sum(len(p.districts) for p in PROVINCES) == 77  # no district listed twice


def test_the_shop_has_a_nepali_name_for_each_district() -> None:
    texts = Path(__file__).resolve().parents[4] / "apps" / "web" / "src" / "i18n"
    names = json.loads((texts / "districtNames.ne.json").read_text("utf-8"))
    assert set(names) == set(DISTRICT_PROVINCE)
    assert len(set(names.values())) == 77  # no name for two of them
    assert all(all("\u0900" <= c <= "\u097f" or c == " " for c in name) for name in names.values())


def test_district_names_are_matched_case_insensitively() -> None:
    assert canonical_district("  kaski ") == "Kaski"
    assert canonical_district("RUKUM EAST") == "Rukum East"
    assert canonical_district("Pokhara") is None  # a city, not a district
    assert canonical_district("") is None
    assert canonical_district(None) is None


@pytest.mark.parametrize(
    ("origin", "destination", "zone"),
    [
        ("Kathmandu", "Kathmandu", Zone.LOCAL),
        ("Kathmandu", "Lalitpur", Zone.LOCAL),  # the valley is one delivery area
        ("Kaski", "Kaski", Zone.LOCAL),
        ("Kathmandu", "Kaski", Zone.CITY),
        ("Kaski", "Bhaktapur", Zone.CITY),
        ("Kathmandu", "Gorkha", Zone.HILL),
        ("Morang", "Ilam", Zone.HILL),
        ("Kathmandu", "Humla", Zone.REMOTE),
        ("Kaski", "Mustang", Zone.REMOTE),
    ],
)
def test_zone_depends_on_where_it_ships_from_and_to(
    origin: str, destination: str, zone: Zone
) -> None:
    assert zone_between(origin, destination) is zone


def test_estimate_adds_days_and_surcharge_for_the_zone() -> None:
    est = estimate(
        origin="Kathmandu",
        destination="Gorkha",
        days_min=1,
        days_max=2,
        base_fee_paisa=10_000,
        cod_offered=True,
    )

    rule = ZONE_RULES[Zone.HILL]
    assert (est.days_min, est.days_max) == (1 + rule.extra_days_min, 2 + rule.extra_days_max)
    assert est.fee_paisa == 10_000 + rule.surcharge_paisa
    assert est.cod_available


def test_local_delivery_keeps_the_sellers_own_promise() -> None:
    est = estimate(
        origin="Lalitpur",
        destination="kathmandu",
        days_min=1,
        days_max=2,
        base_fee_paisa=5_000,
        cod_offered=True,
    )

    assert (est.zone, est.days_min, est.days_max, est.fee_paisa) == (Zone.LOCAL, 1, 2, 5_000)


def test_remote_districts_have_no_cash_on_delivery() -> None:
    est = estimate(
        origin="Kathmandu",
        destination="Humla",
        days_min=2,
        days_max=3,
        base_fee_paisa=0,
        cod_offered=True,
    )

    assert not est.cod_available
    assert est.days_max > est.days_min


def test_cod_needs_the_seller_to_offer_it() -> None:
    est = estimate(
        origin="Kathmandu",
        destination="Kathmandu",
        days_min=1,
        days_max=1,
        base_fee_paisa=0,
        cod_offered=False,
    )

    assert not est.cod_available


def test_unknown_origin_falls_back_to_kathmandu() -> None:
    est = estimate(
        origin=None,
        destination="Bhaktapur",
        days_min=1,
        days_max=1,
        base_fee_paisa=0,
        cod_offered=True,
    )

    assert est.zone is Zone.LOCAL


def test_unknown_destination_is_rejected() -> None:
    with pytest.raises(ValueError, match="unknown district"):
        estimate(
            origin="Kathmandu",
            destination="Atlantis",
            days_min=1,
            days_max=1,
            base_fee_paisa=0,
            cod_offered=True,
        )


def test_further_zones_never_cost_less_or_arrive_sooner() -> None:
    order = [Zone.LOCAL, Zone.CITY, Zone.HILL, Zone.REMOTE]
    rules = [ZONE_RULES[z] for z in order]
    for nearer, further in pairwise(rules):
        assert further.surcharge_paisa >= nearer.surcharge_paisa
        assert further.extra_days_min >= nearer.extra_days_min
        assert further.extra_days_max >= nearer.extra_days_max
