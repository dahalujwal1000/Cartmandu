"""Database access for addresses. No business rules here."""

import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.checkout.models import Address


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
