"""Pickup points (Nepal roadmap N13, ADR 0035): the admin-managed list of courier counters.

Checkout asks for an active point and lowers each parcel's delivery fee; the order keeps a
snapshot of the point, so the rider and the buyer see it even after the point changes.
Other modules use this service, never the models.
"""

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import DomainError, NotFoundError
from app.modules.pickup.models import PickupPoint
from app.modules.pickup.schemas import (
    PickupPointIn,
    PickupPointList,
    PickupPointOut,
    PickupPointUpdate,
)

MAX_LISTED = 200


class PickupPointNotFoundError(NotFoundError):
    code = "pickup_point_not_found"
    title = "Pickup point not found"


class PickupPointUnavailableError(DomainError):
    status_code = 422
    code = "pickup_point_unavailable"
    title = "That pickup point is not taking parcels. Choose another or delivery to the door."


def discount_paisa() -> int:
    return get_settings().pickup_discount_paisa


def public_list(session: Session, district: str | None) -> PickupPointList:
    """Active points; those in the buyer's district first (others are allowed, just later)."""
    rows = session.scalars(select(PickupPoint).where(PickupPoint.is_active).limit(MAX_LISTED)).all()
    near = (district or "").casefold()
    rows = sorted(rows, key=lambda p: (p.district.casefold() != near, p.district, p.name))
    return PickupPointList(
        items=[PickupPointOut.model_validate(p) for p in rows], discount_paisa=discount_paisa()
    )


def admin_list(session: Session) -> list[PickupPointOut]:
    rows = session.scalars(
        select(PickupPoint).order_by(PickupPoint.district, PickupPoint.name).limit(MAX_LISTED)
    ).all()
    return [PickupPointOut.model_validate(p) for p in rows]


def create(session: Session, body: PickupPointIn) -> PickupPoint:
    """Does not commit: the admin service audits it in the same transaction."""
    point = PickupPoint(**body.model_dump())
    session.add(point)
    session.flush()
    return point


def update(session: Session, point_id: uuid.UUID, body: PickupPointUpdate) -> PickupPoint:
    """Does not commit."""
    point = session.get(PickupPoint, point_id)
    if point is None:
        raise PickupPointNotFoundError()
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(point, field, value)
    session.flush()
    return point


def snapshot(session: Session, point_id: uuid.UUID) -> dict[str, Any]:
    """The point as the order keeps it. Refuses unknown and hidden points."""
    point = session.get(PickupPoint, point_id)
    if point is None or not point.is_active:
        raise PickupPointUnavailableError()
    return {
        "id": str(point.id),
        "name": point.name,
        "district": point.district,
        "address": point.address,
        "opening_hours": point.opening_hours,
        "phone": point.phone,
    }


# Synthetic counters for the demo (decision D4): made-up names, addresses and phone numbers,
# in twelve districts, most of them outside the Kathmandu valley where door delivery costs more.
DEMO_POINTS: tuple[tuple[str, str, str, str], ...] = (
    (
        "Baneshwor Pickup Counter",
        "Kathmandu",
        "New Baneshwor Chowk, near the bus stop",
        "9800000201",
    ),
    (
        "Pulchowk Pickup Counter",
        "Lalitpur",
        "Pulchowk, opposite the engineering campus",
        "9800000202",
    ),
    ("Suryabinayak Pickup Counter", "Bhaktapur", "Suryabinayak Chowk, ground floor", "9800000203"),
    ("Lakeside Pickup Counter", "Kaski", "Lakeside Road 6, beside the boat stand", "9800000204"),
    (
        "Narayangadh Pickup Counter",
        "Chitwan",
        "Pulchowk, Narayangadh, near the bridge",
        "9800000205",
    ),
    ("Traffic Chowk Pickup Counter", "Rupandehi", "Traffic Chowk, Butwal", "9800000206"),
    ("Mahendrapul Pickup Counter", "Morang", "Mahendra Chowk, Biratnagar", "9800000207"),
    ("Dharan Bazaar Pickup Counter", "Sunsari", "Bhanu Chowk, Dharan", "9800000208"),
    (
        "Birta Chowk Pickup Counter",
        "Jhapa",
        "Birtamod main road, near the clock tower",
        "9800000209",
    ),
    ("Ghantaghar Pickup Counter", "Parsa", "Ghantaghar, Birgunj", "9800000210"),
    ("BP Chowk Pickup Counter", "Banke", "BP Chowk, Nepalgunj", "9800000211"),
    ("Hatiya Pickup Counter", "Kailali", "Hatiya Chowk, Dhangadhi", "9800000212"),
)


def seed_demo(session: Session) -> int:
    """Create the demo points that do not exist yet (by name). Commits. Returns how many."""
    existing = set(session.scalars(select(PickupPoint.name)).all())
    created = 0
    for name, district, address, phone in DEMO_POINTS:
        if name in existing:
            continue
        session.add(
            PickupPoint(
                name=name,
                district=district,
                address=address,
                opening_hours="Sun-Fri 9:00-18:00",
                phone=phone,
            )
        )
        created += 1
    session.commit()
    return created
