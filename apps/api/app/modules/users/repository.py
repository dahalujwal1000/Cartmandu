"""Database access for users. No business rules here."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.users.models import SellerProfile, User, UserRole


def get_by_id(session: Session, user_id: uuid.UUID) -> User | None:
    return session.get(User, user_id)


def get_by_email(session: Session, email: str) -> User | None:
    return session.scalar(select(User).where(User.email == email))


def add(session: Session, user: User) -> User:
    session.add(user)
    session.flush()
    return user


def get_seller_profiles(session: Session, user_ids: list[uuid.UUID]) -> list[SellerProfile]:
    if not user_ids:
        return []
    return list(session.scalars(select(SellerProfile).where(SellerProfile.user_id.in_(user_ids))))


def active_ids_with_role(session: Session, role: UserRole) -> list[uuid.UUID]:
    return list(
        session.scalars(
            select(User.id)
            .where(User.role == role, User.is_active.is_(True), User.deleted_at.is_(None))
            .order_by(User.created_at, User.id)
        )
    )
