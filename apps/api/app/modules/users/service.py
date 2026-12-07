"""User business rules. Other modules use this service, never the users repository or models.

`User` and `UserRole` are re-exported here so other modules can type-annotate with them.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.core.security import hash_password
from app.modules.users import repository
from app.modules.users.models import (
    SellerProfile,
    SellerVerificationStatus,
    User,
    UserRole,
)

__all__ = [
    "EmailAlreadyRegisteredError",
    "SellerDetails",
    "SellerSummary",
    "User",
    "UserRole",
    "create_user",
    "find_by_email",
    "get_active_user",
    "get_seller_summaries",
    "mark_seller_verified",
    "normalize_email",
    "update_password_hash",
]


class EmailAlreadyRegisteredError(ConflictError):
    code = "email_taken"
    title = "An account with this email already exists"


@dataclass(frozen=True)
class SellerDetails:
    business_name: str
    pan_vat_number: str
    ships_from_district: str | None = None


@dataclass(frozen=True)
class SellerSummary:
    """What other modules may show about a seller (no contact details)."""

    user_id: uuid.UUID
    business_name: str
    verified: bool
    ships_from_district: str | None = None


def normalize_email(email: str) -> str:
    return email.strip().lower()


def find_by_email(session: Session, email: str) -> User | None:
    return repository.get_by_email(session, normalize_email(email))


def get_active_user(session: Session, user_id: uuid.UUID) -> User | None:
    user = repository.get_by_id(session, user_id)
    if user is None or not user.is_active or user.deleted_at is not None:
        return None
    return user


def active_rider_ids(session: Session) -> list[uuid.UUID]:
    """Every rider who can take deliveries, oldest account first."""
    return repository.active_ids_with_role(session, UserRole.RIDER)


def create_user(
    session: Session,
    *,
    email: str,
    password: str,
    full_name: str,
    role: UserRole,
    seller: SellerDetails | None = None,
) -> User:
    """Create a registered (non-guest) user. Sellers must supply business details."""
    if (role is UserRole.SELLER) != (seller is not None):
        raise ValueError("seller details are required for sellers and only for sellers")

    email = normalize_email(email)
    if repository.get_by_email(session, email) is not None:
        raise EmailAlreadyRegisteredError()

    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password),
        role=role,
        is_guest=False,
    )
    if seller is not None:
        user.seller_profile = SellerProfile(
            business_name=seller.business_name,
            pan_vat_number=seller.pan_vat_number,
            ships_from_district=seller.ships_from_district,
        )
    try:
        repository.add(session, user)
    except IntegrityError as exc:  # concurrent registration with the same email
        session.rollback()
        raise EmailAlreadyRegisteredError() from exc
    return user


def create_guest(session: Session, *, full_name: str, phone: str) -> User:
    """A buyer record for guest checkout: no email, no password, cannot sign in."""
    user = User(
        email=None,
        full_name=full_name,
        phone=phone,
        password_hash=None,
        role=UserRole.BUYER,
        is_guest=True,
    )
    repository.add(session, user)
    return user


def update_password_hash(user: User, new_hash: str) -> None:
    user.password_hash = new_hash


def get_seller_summaries(
    session: Session, user_ids: list[uuid.UUID]
) -> dict[uuid.UUID, SellerSummary]:
    return {
        profile.user_id: SellerSummary(
            user_id=profile.user_id,
            business_name=profile.business_name,
            verified=profile.verification_status is SellerVerificationStatus.VERIFIED,
            ships_from_district=profile.ships_from_district,
        )
        for profile in repository.get_seller_profiles(session, user_ids)
    }


def set_ships_from(user: User, district: str | None) -> None:
    """Used by the catalogue import to keep a seller's dispatch district up to date."""
    if user.seller_profile is None:
        raise ValueError("user has no seller profile")
    user.seller_profile.ships_from_district = district


def mark_seller_verified(user: User) -> None:
    """Used by the demo seed. Admin verification with an audit row comes in Phase 3."""
    if user.seller_profile is None:
        raise ValueError("user has no seller profile")
    user.seller_profile.verification_status = SellerVerificationStatus.VERIFIED
