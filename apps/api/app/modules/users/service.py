"""User business rules. Other modules use this service, never the users repository or models.

`User` and `UserRole` are re-exported here so other modules can type-annotate with them.
"""

import re
import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Select, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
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
    "PhoneAlreadyRegisteredError",
    "SellerAccount",
    "SellerDetails",
    "SellerNotFoundError",
    "SellerSummary",
    "SellerVerificationStatus",
    "User",
    "UserRole",
    "create_google_user",
    "create_phone_user",
    "create_user",
    "find_by_email",
    "find_by_google_sub",
    "find_by_sign_in_phone",
    "get_active_user",
    "get_by_id",
    "get_seller_summaries",
    "link_google",
    "mark_seller_verified",
    "matching_seller_ids",
    "may_list",
    "normalize_email",
    "set_password",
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
    slug: str = ""
    pan_vat_number: str = ""  # printed on receipts (M8)
    vat_registered: bool = False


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
            slug=shop_slug(session, seller.business_name),
            pan_vat_number=seller.pan_vat_number,
            ships_from_district=seller.ships_from_district,
        )
    try:
        repository.add(session, user)
    except IntegrityError as exc:  # concurrent registration with the same email
        session.rollback()
        raise EmailAlreadyRegisteredError() from exc
    return user


def create_google_user(
    session: Session,
    *,
    email: str,
    full_name: str,
    google_sub: str,
    role: UserRole,
    seller: SellerDetails | None = None,
) -> User:
    """A buyer or seller who signs in with Google (ADR 0012): no password, Google's id stored."""
    if role not in (UserRole.BUYER, UserRole.SELLER):
        raise ValueError("only buyers and sellers sign up with Google")
    if (role is UserRole.SELLER) != (seller is not None):
        raise ValueError("seller details are required for sellers and only for sellers")
    email = normalize_email(email)
    if repository.get_by_email(session, email) is not None:
        raise EmailAlreadyRegisteredError()
    user = User(
        email=email,
        full_name=full_name,
        password_hash=None,
        google_sub=google_sub,
        role=role,
        is_guest=False,
    )
    if seller is not None:
        user.seller_profile = SellerProfile(
            business_name=seller.business_name,
            slug=shop_slug(session, seller.business_name),
            pan_vat_number=seller.pan_vat_number,
            ships_from_district=seller.ships_from_district,
        )
    try:
        repository.add(session, user)
    except IntegrityError as exc:  # the same Google account or email signing up twice at once
        session.rollback()
        raise EmailAlreadyRegisteredError() from exc
    return user


def find_by_google_sub(session: Session, sub: str) -> User | None:
    return repository.get_by_google_sub(session, sub)


def link_google(user: User, sub: str) -> None:
    """Remember the Google account of an existing user whose verified email matched."""
    user.google_sub = sub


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


class PhoneAlreadyRegisteredError(ConflictError):
    code = "phone_taken"
    title = "An account with this mobile number already exists"


def find_by_sign_in_phone(session: Session, phone: str) -> User | None:
    return repository.get_by_sign_in_phone(session, phone)


def create_phone_user(session: Session, *, phone: str, full_name: str) -> User:
    """A buyer who signs up with a mobile number proven by an SMS code (ADR 0013): no email,
    no password. The number is also kept as the contact phone."""
    user = User(
        email=None,
        full_name=full_name,
        phone=phone,
        sign_in_phone=phone,
        password_hash=None,
        role=UserRole.BUYER,
        is_guest=False,
    )
    try:
        repository.add(session, user)
    except IntegrityError as exc:  # the same number verified twice at once
        session.rollback()
        raise PhoneAlreadyRegisteredError() from exc
    return user


def get_by_id(session: Session, user_id: uuid.UUID) -> User | None:
    return session.get(User, user_id)


def set_password(user: User, password: str) -> None:
    """Replace the password and end every existing session (the token version changes)."""
    user.password_hash = hash_password(password)
    user.token_version += 1


def matching_seller_ids(term: str) -> Select[uuid.UUID]:
    """A subquery for filtering a caller's own records by shop name."""
    return select(SellerProfile.user_id).where(
        SellerProfile.business_name.icontains(term, autoescape=True)
    )


def get_seller_summaries(
    session: Session, user_ids: list[uuid.UUID]
) -> dict[uuid.UUID, SellerSummary]:
    return {
        profile.user_id: SellerSummary(
            user_id=profile.user_id,
            business_name=profile.business_name,
            verified=profile.verification_status is SellerVerificationStatus.VERIFIED,
            ships_from_district=profile.ships_from_district,
            slug=profile.slug,
            pan_vat_number=profile.pan_vat_number,
            vat_registered=profile.vat_registered,
        )
        for profile in repository.get_seller_profiles(session, user_ids)
    }


def set_ships_from(user: User, district: str | None) -> None:
    """Used by the catalogue import to keep a seller's dispatch district up to date."""
    if user.seller_profile is None:
        raise ValueError("user has no seller profile")
    user.seller_profile.ships_from_district = district


def may_list(user: User) -> bool:
    """Whether the catalogue import may add listings for this seller: no admin has rejected the
    shop or switched the account off."""
    profile = user.seller_profile
    return (
        user.is_active
        and profile is not None
        and profile.verification_status is not SellerVerificationStatus.REJECTED
    )


def mark_seller_verified(user: User) -> None:
    """Used by the demo seed. Admin verification with an audit row comes in Phase 3."""
    if user.seller_profile is None:
        raise ValueError("user has no seller profile")
    user.seller_profile.verification_status = SellerVerificationStatus.VERIFIED


# --- Seller verification (admin panel, ADR 0011) -------------------------------------------


class SellerNotFoundError(NotFoundError):
    code = "seller_not_found"
    title = "Seller not found"


@dataclass(frozen=True)
class SellerAccount:
    """A seller as the admin sees them when deciding on verification."""

    user_id: uuid.UUID
    business_name: str
    pan_vat_number: str
    ships_from_district: str | None
    full_name: str
    email: str | None
    phone: str | None
    status: SellerVerificationStatus
    registered_at: datetime
    status_changed_at: datetime


def _account(user: User, profile: SellerProfile) -> SellerAccount:
    return SellerAccount(
        user_id=user.id,
        business_name=profile.business_name,
        pan_vat_number=profile.pan_vat_number,
        ships_from_district=profile.ships_from_district,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        status=profile.verification_status,
        registered_at=user.created_at,
        status_changed_at=profile.updated_at,
    )


def list_sellers(
    session: Session,
    status: SellerVerificationStatus,
    *,
    q: str | None = None,
    limit: int,
    offset: int,
) -> tuple[list[SellerAccount], int]:
    rows, total = repository.list_sellers(
        session, status=status, q=(q or "").strip() or None, limit=limit, offset=offset
    )
    return [_account(u, p) for u, p in rows], total


def seller_status_counts(session: Session) -> dict[SellerVerificationStatus, int]:
    counts = repository.seller_status_counts(session)
    return {status: counts.get(status, 0) for status in SellerVerificationStatus}


def set_seller_status(
    session: Session, user_id: uuid.UUID, status: SellerVerificationStatus
) -> tuple[SellerVerificationStatus, SellerAccount]:
    """Lock the seller's profile and set its status. Returns the old status. Does not commit."""
    found = repository.lock_seller(session, user_id)
    if found is None:
        raise SellerNotFoundError()
    user, profile = found
    old = profile.verification_status
    if old is not status:
        profile.verification_status = status
        session.flush()
    return old, _account(user, profile)


def full_names(session: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    return repository.names(session, list(set(user_ids)))


def phones(session: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    """Contact numbers, for the admin panel only (an admin calls people to settle a case)."""
    return repository.phones(session, list(set(user_ids)))


def joined_at(session: Session, user_id: uuid.UUID) -> datetime | None:
    """When the account was made (the fake-review detector weighs new accounts)."""
    user = session.get(User, user_id)
    return user.created_at if user is not None else None


DELETED_NAME = "Deleted user"


def update_profile(
    user: User, *, full_name: str | None, phone: str | None, clear_phone: bool
) -> None:
    if full_name is not None:
        user.full_name = full_name
    if clear_phone:
        user.phone = None
    elif phone is not None:
        user.phone = phone


def muted_kinds(user: User) -> list[str]:
    muted = (user.notification_prefs or {}).get("muted", [])
    return [str(k) for k in muted] if isinstance(muted, list) else []


def sms_updates(user: User) -> bool:
    """Whether key order updates also go by SMS when the user has a phone (N7). On by default."""
    return (user.notification_prefs or {}).get("sms_updates", True) is not False


def set_sms_updates(user: User, on: bool) -> None:
    user.notification_prefs = {**(user.notification_prefs or {}), "sms_updates": on}


def set_muted_kinds(user: User, kinds: list[str]) -> None:
    user.notification_prefs = {**(user.notification_prefs or {}), "muted": sorted(set(kinds))}


def anonymise(user: User, now: datetime) -> None:
    """Delete an account but keep its id, so orders, ledger rows and reviews stay whole (M4).
    Every way to sign in goes, and every session ends (the token version changes)."""
    user.full_name = DELETED_NAME
    user.email = None
    user.phone = None
    user.sign_in_phone = None
    user.password_hash = None
    user.google_sub = None
    user.notification_prefs = {}
    user.is_active = False
    user.deleted_at = now
    user.token_version += 1


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")[:80] or "shop"


def shop_slug(session: Session, business_name: str) -> str:
    """A free shop address from the business name: "Hamro Juta Pasal" -> "hamro-juta-pasal",
    then "-2", "-3" if taken."""
    base = _slugify(business_name)
    taken = set(
        session.scalars(select(SellerProfile.slug).where(SellerProfile.slug.like(f"{base}%")))
    )
    # Profiles added in this transaction but not flushed yet.
    taken |= {
        o.slug for o in session.new if isinstance(o, SellerProfile) and getattr(o, "slug", None)
    }
    if base not in taken:
        return base
    n = 2
    while f"{base}-{n}" in taken:
        n += 1
    return f"{base}-{n}"


def seller_by_slug(session: Session, slug: str) -> SellerSummary | None:
    profile = session.scalar(select(SellerProfile).where(SellerProfile.slug == slug))
    if profile is None or not profile.user.is_active or profile.user.deleted_at is not None:
        return None
    return get_seller_summaries(session, [profile.user_id]).get(profile.user_id)


def set_vat_registered(user: User, registered: bool) -> None:
    """Seeding only (M8): whether the synthetic seller is VAT-registered."""
    if user.seller_profile is not None:
        user.seller_profile.vat_registered = registered


# --- Admin user management (M10a) ------------------------------------------------------------


def search_users(
    session: Session, *, q: str | None, role: UserRole | None, limit: int, offset: int
) -> tuple[list[User], int]:
    return repository.search(session, q=q, role=role, limit=limit, offset=offset)


def count_active_admins(session: Session) -> int:
    return repository.count_active_admins(session)


def set_active(user: User, active: bool) -> None:
    """Deactivating also bumps token_version, so every token already issued stops working."""
    user.is_active = active
    if not active:
        user.token_version += 1


def seller_id_by_business_name(session: Session, business_name: str) -> uuid.UUID | None:
    """For seeding demo ads (ADR 0032): the seller account behind a business name."""
    return session.scalar(
        select(SellerProfile.user_id).where(SellerProfile.business_name == business_name)
    )
