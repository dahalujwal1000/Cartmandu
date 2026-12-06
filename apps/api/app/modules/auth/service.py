"""Authentication rules: registration, login, token issue and verification. No HTTP here."""

from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import DomainError, NotAuthenticatedError
from app.core.security import (
    InvalidTokenError,
    TokenType,
    create_token,
    decode_token,
    hash_password,
    new_csrf_token,
    password_needs_rehash,
    verify_password,
)
from app.modules.auth.schemas import RegisterRequest
from app.modules.users import service as users_service
from app.modules.users.service import SellerDetails, User, UserRole


class InvalidCredentialsError(DomainError):
    status_code = 401
    code = "invalid_credentials"
    # Deliberately does not say which part was wrong (no account enumeration).
    title = "Email or password is incorrect"


@dataclass(frozen=True)
class SessionTokens:
    access_token: str
    refresh_token: str
    csrf_token: str


def register(
    session: Session, data: RegisterRequest, settings: Settings
) -> tuple[User, SessionTokens]:
    seller = None
    if data.role == "seller":
        assert data.business_name is not None and data.pan_vat_number is not None  # noqa: S101
        seller = SellerDetails(business_name=data.business_name, pan_vat_number=data.pan_vat_number)

    user = users_service.create_user(
        session,
        email=str(data.email),
        password=data.password,
        full_name=data.full_name,
        role=UserRole(data.role),
        seller=seller,
    )
    session.commit()
    return user, issue_tokens(user, settings)


def authenticate(
    session: Session, email: str, password: str, settings: Settings
) -> tuple[User, SessionTokens]:
    user = users_service.find_by_email(session, email)
    # verify_password always runs (against a dummy hash if needed) to keep timing uniform.
    password_ok = verify_password(password, user.password_hash if user else None)
    if user is None or not password_ok or users_service.get_active_user(session, user.id) is None:
        raise InvalidCredentialsError()

    assert user.password_hash is not None  # noqa: S101 - verify_password returned True
    if password_needs_rehash(user.password_hash):
        users_service.update_password_hash(user, hash_password(password))
        session.commit()
    return user, issue_tokens(user, settings)


def issue_tokens(user: User, settings: Settings) -> SessionTokens:
    def make(token_type: TokenType, lifetime: timedelta) -> str:
        return create_token(
            user_id=user.id,
            role=user.role.value,
            token_version=user.token_version,
            token_type=token_type,
            secret=settings.jwt_secret,
            lifetime=lifetime,
        )

    return SessionTokens(
        access_token=make("access", timedelta(minutes=settings.access_token_minutes)),
        refresh_token=make("refresh", timedelta(days=settings.refresh_token_days)),
        csrf_token=new_csrf_token(),
    )


def resolve_token(session: Session, token: str, token_type: TokenType, settings: Settings) -> User:
    """Return the active user a token belongs to, or raise NotAuthenticatedError.

    The role and token version are re-checked against the database, so a role change,
    deactivation or sign-out-everywhere takes effect immediately rather than at token expiry.
    """
    try:
        claims = decode_token(token, secret=settings.jwt_secret, expected_type=token_type)
    except InvalidTokenError as exc:
        raise NotAuthenticatedError("Your session has expired. Please sign in again.") from exc

    user = users_service.get_active_user(session, claims.user_id)
    if user is None or user.token_version != claims.token_version or user.role.value != claims.role:
        raise NotAuthenticatedError("Your session has expired. Please sign in again.")
    return user


def refresh(session: Session, refresh_token: str, settings: Settings) -> tuple[User, SessionTokens]:
    user = resolve_token(session, refresh_token, "refresh", settings)
    return user, issue_tokens(user, settings)
