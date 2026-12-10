import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Enum, ForeignKey, String, false, true
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class UserRole(enum.StrEnum):
    BUYER = "buyer"
    SELLER = "seller"
    RIDER = "rider"
    ADMIN = "admin"


class SellerVerificationStatus(enum.StrEnum):
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"


def _enum_values(enum_cls: type[enum.Enum]) -> list[str]:
    return [str(member.value) for member in enum_cls]


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "users"

    # Stored lower-cased. Nullable because guest checkout users (Phase 3) may have no email.
    email: Mapped[str | None] = mapped_column(String(320), unique=True)
    full_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str | None] = mapped_column(String(20))
    # The mobile number (10 digits, no +977) proven by an SMS code; signs the user in (ADR 0013).
    # Separate from `phone`, a contact number that was never verified and may be shared.
    sign_in_phone: Mapped[str | None] = mapped_column(String(10), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # Google's stable account id ("sub") once the user signs in with Google (ADR 0012).
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True)
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role", values_callable=_enum_values)
    )
    is_guest: Mapped[bool] = mapped_column(default=False, server_default=false())
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    # Incrementing this invalidates every token issued to the user (sign out everywhere).
    token_version: Mapped[int] = mapped_column(default=0, server_default="0")
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Message kinds the user does not want by email or SMS ("order_shipped"); the app list
    # always shows them (M4).
    notification_prefs: Mapped[dict[str, Any]] = mapped_column(
        JSONB, default=dict, server_default="{}"
    )

    seller_profile: Mapped["SellerProfile | None"] = relationship(
        back_populates="user", lazy="selectin"
    )


class SellerProfile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Seller business details captured for verification (E-Commerce Act 2024 direction)."""

    __tablename__ = "seller_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), unique=True
    )
    business_name: Mapped[str] = mapped_column(String(160))
    # The shop's public address, /shops/{slug} (M5); made from the business name.
    slug: Mapped[str] = mapped_column(String(90), unique=True)
    pan_vat_number: Mapped[str] = mapped_column(String(9))  # synthetic values only
    # Registered for VAT (synthetic, M8): receipts then show the 13% VAT included in the price.
    vat_registered: Mapped[bool] = mapped_column(default=False, server_default="false")
    # District the seller dispatches from; drives the delivery estimate (ADR 0005).
    ships_from_district: Mapped[str | None] = mapped_column(String(40))
    verification_status: Mapped[SellerVerificationStatus] = mapped_column(
        Enum(
            SellerVerificationStatus,
            name="seller_verification_status",
            values_callable=_enum_values,
        ),
        default=SellerVerificationStatus.PENDING,
        server_default=SellerVerificationStatus.PENDING.value,
        index=True,
    )

    user: Mapped[User] = relationship(back_populates="seller_profile")
