"""Database access for users. No business rules here."""

import uuid

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from app.core.db import for_update
from app.modules.users.models import SellerProfile, SellerVerificationStatus, User, UserRole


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


def _like_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_sellers(
    session: Session,
    *,
    status: SellerVerificationStatus,
    q: str | None,
    limit: int,
    offset: int,
) -> tuple[list[tuple[User, SellerProfile]], int]:
    """Sellers with a given verification status: oldest application first, so the queue is fair."""
    query = (
        select(User, SellerProfile)
        .join(SellerProfile, SellerProfile.user_id == User.id)
        .where(SellerProfile.verification_status == status, User.deleted_at.is_(None))
    )
    if q:
        pattern = f"%{_like_escape(q)}%"
        query = query.where(
            or_(
                SellerProfile.business_name.ilike(pattern, escape="\\"),
                SellerProfile.pan_vat_number.ilike(pattern, escape="\\"),
                func.coalesce(User.email, "").ilike(pattern, escape="\\"),
            )
        )
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = session.execute(
        query.order_by(SellerProfile.created_at, SellerProfile.id).limit(limit).offset(offset)
    ).all()
    return [(user, profile) for user, profile in rows], total


def seller_status_counts(session: Session) -> dict[SellerVerificationStatus, int]:
    rows = session.execute(
        select(SellerProfile.verification_status, func.count())
        .join(User, User.id == SellerProfile.user_id)
        .where(User.deleted_at.is_(None))
        .group_by(SellerProfile.verification_status)
    ).all()
    return {status: int(n) for status, n in rows}


def lock_seller(session: Session, user_id: uuid.UUID) -> tuple[User, SellerProfile] | None:
    row = session.execute(
        for_update(
            select(User, SellerProfile)
            .join(SellerProfile, SellerProfile.user_id == User.id)
            .where(User.id == user_id, User.deleted_at.is_(None)),
            of=SellerProfile,
        )
    ).first()
    return (row[0], row[1]) if row else None


def names(session: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not user_ids:
        return {}
    return dict(session.execute(select(User.id, User.full_name).where(User.id.in_(user_ids))).all())


def phones(session: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not user_ids:
        return {}
    rows = session.execute(
        select(User.id, User.phone).where(User.id.in_(user_ids), User.phone.is_not(None))
    ).all()
    return {user_id: phone for user_id, phone in rows if phone}


def get_by_google_sub(session: Session, sub: str) -> User | None:
    return session.scalar(select(User).where(User.google_sub == sub))


def get_by_sign_in_phone(session: Session, phone: str) -> User | None:
    return session.scalar(select(User).where(User.sign_in_phone == phone))


def search(
    session: Session, *, q: str | None, role: UserRole | None, limit: int, offset: int
) -> tuple[list[User], int]:
    where: list[ColumnElement[bool]] = [User.is_guest.is_(False), User.deleted_at.is_(None)]
    if role is not None:
        where.append(User.role == role)
    if q:
        like = f"%{q.lower()}%"
        where.append(
            or_(
                func.lower(User.email).like(like),
                func.lower(User.full_name).like(like),
                User.phone.like(like),
            )
        )
    total = session.scalar(select(func.count()).select_from(User).where(*where)) or 0
    rows = session.scalars(
        select(User)
        .where(*where)
        .order_by(User.created_at.desc(), User.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return list(rows), int(total)


def count_active_admins(session: Session) -> int:
    return int(
        session.scalar(
            select(func.count())
            .select_from(User)
            .where(User.role == UserRole.ADMIN, User.is_active.is_(True), User.deleted_at.is_(None))
        )
        or 0
    )
