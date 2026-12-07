"""Landmark address validation and the address quality check (AGENTS.md 8.5)."""

from typing import Any

import pytest
from pydantic import ValidationError

from app.modules.checkout.schemas import AddressInput, QuoteRequest
from app.modules.checkout.service import quality_flags

# Synthetic data only (AGENTS.md rule 2).
VALID: dict[str, Any] = {
    "recipient_name": "Sita  Demo",
    "phone": "9800000001",
    "province": "Bagmati",
    "district": "Lalitpur",
    "municipality": "Lalitpur Metropolitan City",
    "ward": 3,
    "tole": "Pulchowk",
    "landmark": "Opposite the engineering campus gate",
}


def address(**changes: Any) -> AddressInput:
    return AddressInput(**{**VALID, **changes})


@pytest.mark.parametrize(
    "phone", ["9800000001", "+977 980-0000001", "977 9800000001", "980 000 0001", "(980)0000001"]
)
def test_phone_numbers_are_normalised(phone: str) -> None:
    assert address(phone=phone).phone == "9800000001"


@pytest.mark.parametrize("phone", ["01-5550000", "980000000", "98000000012", "abcdefghij", ""])
def test_non_mobile_numbers_are_rejected(phone: str) -> None:
    with pytest.raises(ValidationError, match="mobile number"):
        address(phone=phone)


def test_names_are_canonicalised() -> None:
    a = address(province="bagmati", district="LALITPUR")

    assert (a.province, a.district, a.recipient_name) == ("Bagmati", "Lalitpur", "Sita Demo")


def test_district_must_be_in_the_province() -> None:
    with pytest.raises(ValidationError, match="Kaski is not in Bagmati province"):
        address(district="Kaski")


@pytest.mark.parametrize(("field", "value"), [("province", "Province 3"), ("district", "Pokhara")])
def test_unknown_places_are_rejected(field: str, value: str) -> None:
    with pytest.raises(ValidationError, match="unknown"):
        address(**{field: value})


@pytest.mark.parametrize("ward", [0, 36])
def test_ward_range(ward: int) -> None:
    with pytest.raises(ValidationError):
        address(ward=ward)


def test_map_pin_needs_both_coordinates_inside_nepal() -> None:
    assert address(lat="27.6767", lng="85.3171").lat is not None
    with pytest.raises(ValidationError, match="both latitude and longitude"):
        address(lat="27.6767")
    with pytest.raises(ValidationError):
        address(lat="51.5", lng="0.12")  # London


def test_blank_optional_fields_become_missing() -> None:
    a = address(tole="   ", landmark="")

    assert (a.tole, a.landmark) == (None, None)


def test_a_complete_address_has_no_flags() -> None:
    assert quality_flags(address()) == []


def test_quality_check_flags_what_a_rider_would_miss() -> None:
    flags = quality_flags(address(ward=None, tole=None, landmark=None))

    assert flags == ["missing_ward", "missing_tole", "missing_landmark"]


def test_a_one_word_landmark_is_flagged_as_too_short() -> None:
    assert quality_flags(address(landmark="near")) == ["short_landmark"]


def test_quote_takes_exactly_one_address() -> None:
    with pytest.raises(ValidationError, match="either address_id or address"):
        QuoteRequest()
    with pytest.raises(ValidationError, match="either address_id or address"):
        QuoteRequest(
            address_id="00000000-0000-0000-0000-000000000001", address=AddressInput(**VALID)
        )
