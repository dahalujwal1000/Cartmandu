"""Database access for addresses and coupons. No business rules here."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import for_update
from app.modules.checkout.models import Address, Coupon


def list_for_user(session: Session, user_id: uuid.UUID) -> Sequence[Address]:
    return session.scalars(
        select(Address)
        .where(Address.user_id == user_id)
        .order_by(Address.is_default.desc(), Address.created_at.desc(), Address.id)
    ).all()


def get_for_user(session: Session, user_id: uuid.UUID, address_id: uuid.UUID) -> Address | None:
    return session.scalar(
        select(Address).where(Address.id == address_id, Address.user_id == user_id)
    )


def add(session: Session, address: Address) -> None:
    session.add(address)
    session.flush()


def delete(session: Session, address: Address) -> None:
    session.delete(address)
    session.flush()


def coupon_by_code(session: Session, code: str, *, lock: bool = False) -> Coupon | None:
    query = select(Coupon).where(Coupon.code == code)
    if lock:
        # Placing an order holds the coupon row, so two checkouts cannot both take its last use.
        query = for_update(query)
    return session.scalar(query)


def get_coupon(session: Session, coupon_id: uuid.UUID) -> Coupon | None:
    return session.get(Coupon, coupon_id)


def list_coupons(session: Session, *, offset: int, limit: int) -> tuple[Sequence[Coupon], int]:
    total = session.scalar(select(func.count()).select_from(Coupon)) or 0
    rows = session.scalars(
        select(Coupon).order_by(Coupon.created_at.desc(), Coupon.id).offset(offset).limit(limit)
    ).all()
    return rows, total


def add_coupon(session: Session, coupon: Coupon) -> None:
    session.add(coupon)
    session.flush()
