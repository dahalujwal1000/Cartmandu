"""Pickup point request and response bodies (Nepal roadmap N13)."""

import re
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.checkout.locations import canonical_district

_PHONE = re.compile(r"^\d{7,10}$")


def _squash(value: object) -> object:
    return " ".join(value.split()) if isinstance(value, str) else value


def _district(value: str) -> str:
    district = canonical_district(value)
    if district is None:
        raise ValueError("unknown district")
    return district


def _phone(value: str) -> str:
    digits = re.sub(r"[\s\-()]", "", value)
    if not _PHONE.match(digits):
        raise ValueError("enter a phone number of 7 to 10 digits")
    return digits


class PickupPointIn(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    district: str
    address: str = Field(min_length=5, max_length=200, description="Street, Tole or landmark")
    opening_hours: str = Field(min_length=3, max_length=80, description="e.g. 'Daily 8:00-19:00'")
    phone: str

    _squash_text = field_validator("name", "address", "opening_hours", mode="before")(_squash)
    _check_district = field_validator("district")(_district)
    _check_phone = field_validator("phone")(_phone)


class PickupPointUpdate(BaseModel):
    """Only the fields sent change. Hide a point with is_active false; it is never deleted."""

    name: str | None = Field(default=None, min_length=3, max_length=80)
    district: str | None = None
    address: str | None = Field(default=None, min_length=5, max_length=200)
    opening_hours: str | None = Field(default=None, min_length=3, max_length=80)
    phone: str | None = None
    is_active: bool | None = None

    _squash_text = field_validator("name", "address", "opening_hours", mode="before")(_squash)

    @field_validator("district")
    @classmethod
    def _check_district(cls, value: str | None) -> str | None:
        return None if value is None else _district(value)

    @field_validator("phone")
    @classmethod
    def _check_phone(cls, value: str | None) -> str | None:
        return None if value is None else _phone(value)


class PickupPointOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    district: str
    address: str
    opening_hours: str
    phone: str
    is_active: bool


class PickupPointList(BaseModel):
    items: list[PickupPointOut] = Field(
        description="Active points: the buyer's district first, then the rest by district"
    )
    discount_paisa: int = Field(description="How much lower each parcel's delivery fee is")
