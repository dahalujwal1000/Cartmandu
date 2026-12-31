"""Authentication rules: registration, login, token issue and verification. No HTTP here."""

import hashlib
import hmac
import logging
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import BackgroundTasks
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import for_update
from app.core.email import real as real_emails
from app.core.email import send_email
from app.core.errors import DomainError, NotAuthenticatedError, TooManyRequestsError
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
from app.modules.auth import reset_email, totp
from app.modules.auth.google import GoogleIdentity
from app.modules.auth.models import (
    AuthSession,
    LoginCode,
    PasswordReset,
    RecoveryCode,
    TwoFactor,
)
from app.modules.auth.passwords import weakness
from app.modules.auth.schemas import GoogleSignInRequest, RegisterRequest
from app.modules.users import service as users_service
from app.modules.users.service import SellerDetails, User, UserRole


class InvalidCredentialsError(DomainError):
    status_code = 401
    code = "invalid_credentials"
    # Deliberately does not say which part was wrong (no account enumeration).
    title = "Email or password is incorrect"


class WeakPasswordError(DomainError):
    code = "weak_password"
    title = "Choose a password that is harder to guess"


def _check_password(password: str, *, email: str | None, name: str | None) -> None:
    reason = weakness(password, email=email, name=name)
    if reason is not None:
        log.info("refused a weak password (%s)", reason)
        raise WeakPasswordError()


class GoogleNotAllowedError(DomainError):
    status_code = 403
    code = "google_not_allowed"
    title = "This account signs in with its email and password"


log = logging.getLogger(__name__)


@dataclass(frozen=True)
class SessionTokens:
    access_token: str
    refresh_token: str
    csrf_token: str
    # False: the cookies last only until the browser closes ("Keep me logged in" unticked).
    remember: bool = True


def register(
    session: Session, data: RegisterRequest, settings: Settings
) -> tuple[User, SessionTokens]:
    _check_password(data.password, email=str(data.email), name=data.full_name)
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
    return user, issue_tokens(session, user, settings)


def authenticate(
    session: Session,
    email: str,
    password: str,
    settings: Settings,
    *,
    remember: bool = True,
    code: str | None = None,
) -> tuple[User, SessionTokens]:
    user = users_service.find_by_email(session, email)
    # verify_password always runs (against a dummy hash if needed) to keep timing uniform.
    password_ok = verify_password(password, user.password_hash if user else None)
    if user is None or not password_ok or users_service.get_active_user(session, user.id) is None:
        raise InvalidCredentialsError()

    assert user.password_hash is not None  # noqa: S101 - verify_password returned True
    _check_second_factor(session, user, code)  # admins with an authenticator app (M10a)
    if password_needs_rehash(user.password_hash):
        users_service.update_password_hash(user, hash_password(password))
        session.commit()
    return user, issue_tokens(session, user, settings, remember=remember)


def issue_tokens(
    session: Session,
    user: User,
    settings: Settings,
    *,
    remember: bool = True,
    session_id: uuid.UUID | None = None,
) -> SessionTokens:
    """New cookies for a session: a new one at sign-in, or the same one (with a later end) on
    refresh. Commits, so the session exists before its tokens are sent."""
    now = _now()
    refresh_life = timedelta(days=settings.refresh_token_days)
    if session_id is None:
        # Drop this user's finished sessions so the table does not grow with every sign-in.
        session.execute(
            delete(AuthSession).where(
                AuthSession.user_id == user.id,
                or_(AuthSession.expires_at <= now, AuthSession.revoked_at.is_not(None)),
            )
        )
        auth_session = AuthSession(user_id=user.id, expires_at=now + refresh_life)
        session.add(auth_session)
        session.flush()
        session_id = auth_session.id
    else:
        session.execute(
            update(AuthSession)
            .where(AuthSession.id == session_id)
            .values(expires_at=now + refresh_life)
        )
    session.commit()
    sid = session_id

    def make(token_type: TokenType, lifetime: timedelta) -> str:
        return create_token(
            user_id=user.id,
            role=user.role.value,
            token_version=user.token_version,
            token_type=token_type,
            session_id=sid,
            secret=settings.jwt_secret,
            lifetime=lifetime,
            remember=remember,
        )

    return SessionTokens(
        access_token=make("access", timedelta(minutes=settings.access_token_minutes)),
        refresh_token=make("refresh", timedelta(days=settings.refresh_token_days)),
        csrf_token=new_csrf_token(),
        remember=remember,
    )


def resolve_token(session: Session, token: str, token_type: TokenType, settings: Settings) -> User:
    return _resolve(session, token, token_type, settings)[0]


def _resolve(
    session: Session, token: str, token_type: TokenType, settings: Settings
) -> tuple[User, bool, uuid.UUID]:
    """Return the active user a token belongs to, its "keep me logged in" choice and its
    session, or raise NotAuthenticatedError.

    The role, token version and session are re-checked against the database, so a role change,
    deactivation, sign-out-everywhere or signing out takes effect immediately rather than at
    token expiry.
    """
    expired = NotAuthenticatedError("Your session has expired. Please sign in again.")
    try:
        claims = decode_token(token, secret=settings.jwt_secret, expected_type=token_type)
    except InvalidTokenError as exc:
        raise expired from exc

    live = session.scalar(
        select(AuthSession.id).where(
            AuthSession.id == claims.session_id,
            AuthSession.user_id == claims.user_id,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > _now(),
        )
    )
    user = users_service.get_active_user(session, claims.user_id)
    if (
        live is None
        or user is None
        or user.token_version != claims.token_version
        or user.role.value != claims.role
    ):
        raise expired
    return user, claims.remember, claims.session_id


def refresh(session: Session, refresh_token: str, settings: Settings) -> tuple[User, SessionTokens]:
    # The new cookies keep the choice made at sign-in, so a browser-session login stays one.
    user, remember, session_id = _resolve(session, refresh_token, "refresh", settings)
    return user, issue_tokens(session, user, settings, remember=remember, session_id=session_id)


def sign_out(session: Session, tokens: list[str | None], settings: Settings) -> None:
    """End the session the cookies belong to, so neither token works again (ADR 0021). Uses
    whichever token still decodes: the access token may have expired, the refresh one rarely."""
    kinds: tuple[TokenType, TokenType] = ("access", "refresh")
    for token, token_type in zip(tokens, kinds, strict=True):
        if not token:
            continue
        try:
            claims = decode_token(token, secret=settings.jwt_secret, expected_type=token_type)
        except InvalidTokenError:
            continue
        session.execute(
            update(AuthSession)
            .where(
                AuthSession.id == claims.session_id,
                AuthSession.user_id == claims.user_id,
                AuthSession.revoked_at.is_(None),
            )
            .values(revoked_at=_now())
        )
        session.commit()
        return


# --- Sign in with Google (ADR 0012) ----------------------------------------------------------

GOOGLE_ROLES = (UserRole.BUYER, UserRole.SELLER)


def _google_name(identity: GoogleIdentity) -> str:
    name = " ".join((identity.name or "").split())[:120]
    if len(name) >= 2:
        return name
    local = identity.email.split("@")[0][:120]
    return local if len(local) >= 2 else "Cartmandu user"


def google_sign_in(
    session: Session, identity: GoogleIdentity, data: GoogleSignInRequest, settings: Settings
) -> tuple[User, SessionTokens, bool]:
    """Sign in with a checked Google identity. Found by Google id, then by verified email (which
    links the Google account); otherwise a new buyer or seller is created. Riders and admins
    never sign in with Google. Returns (user, tokens, created)."""
    created = False
    user = users_service.find_by_google_sub(session, identity.sub)
    if user is None:
        user = users_service.find_by_email(session, identity.email)
        if user is not None:
            if user.role not in GOOGLE_ROLES or user.google_sub not in (None, identity.sub):
                raise GoogleNotAllowedError()
            users_service.link_google(user, identity.sub)
        else:
            seller = None
            if data.role == "seller":
                assert data.business_name and data.pan_vat_number  # noqa: S101 - schema checked
                seller = SellerDetails(data.business_name, data.pan_vat_number)
            user = users_service.create_google_user(
                session,
                email=identity.email,
                full_name=_google_name(identity),
                google_sub=identity.sub,
                role=UserRole(data.role),
                seller=seller,
            )
            created = True
    if user.role not in GOOGLE_ROLES or users_service.get_active_user(session, user.id) is None:
        raise GoogleNotAllowedError()
    session.commit()
    return user, issue_tokens(session, user, settings, remember=data.remember), created


# --- Sign in with a mobile number and SMS code (ADR 0013) ------------------------------------

CODE_LIFETIME = timedelta(minutes=5)
MAX_CODE_ATTEMPTS = 5
RESEND_AFTER_SECONDS = 30
CODES_PER_PHONE_PER_HOUR = 5


class CodeInvalidError(DomainError):
    status_code = 400
    code = "code_invalid"
    title = "That code didn't match or has expired"


class CodeAttemptsExceededError(DomainError):
    status_code = 429
    code = "code_attempts_exceeded"
    title = "Too many wrong codes. Ask for a new code."


class NameRequiredError(DomainError):
    status_code = 422
    code = "name_required"
    title = "This number has no account yet. Add your name to create one."


class AccountUnavailableError(DomainError):
    status_code = 403
    code = "account_unavailable"
    title = "This account cannot sign in. Contact support."


class SmsSender:
    """Development stand-in for SMS (AGENTS.md 8.4): writes the code to the API log.

    The code itself is logged only in development and test; elsewhere just the fact it was sent.
    """

    def send_login_code(self, *, phone: str, code: str) -> None:
        if get_settings().app_env in ("development", "test"):
            log.info("sign-in code for %s: %s", phone, code)
        else:  # pragma: no cover - no real environment runs the console sender
            log.info("sign-in code sent to %s", _mask(phone))

    def send_reset_link(self, *, email: str, link: str) -> None:
        if get_settings().app_env in ("development", "test") and not real_emails():
            log.info("password reset link for %s: %s", email, link)
        minutes = int(RESET_LIFETIME.total_seconds() // 60)
        if send_email(email, reset_email.SUBJECT, reset_email.reset_email(link, minutes)):
            log.info("password reset link sent")


def _mask(phone: str) -> str:
    return phone[:2] + "*****" + phone[-3:]


sms = SmsSender()


def _code_hash(phone: str, code: str, settings: Settings) -> str:
    """HMAC with a server secret: a leaked table alone cannot be brute-forced offline."""
    key = settings.jwt_secret.encode()
    return hmac.new(key, f"login-code:{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def _now() -> datetime:
    return datetime.now(UTC)


def request_login_code(session: Session, phone: str, settings: Settings) -> int:
    """Text a 6-digit code to `phone` (10 digits). Returns the seconds before another may be
    asked for. Earlier unused codes for the number stop working."""
    now = _now()
    latest = session.scalar(
        select(LoginCode.created_at)
        .where(LoginCode.phone == phone)
        .order_by(LoginCode.created_at.desc())
        .limit(1)
    )
    if latest is not None:
        wait = RESEND_AFTER_SECONDS - (now - latest).total_seconds()
        if wait > 0:
            raise TooManyRequestsError(retry_after_seconds=max(1, int(wait + 0.999)))
    sent_last_hour = session.scalar(
        select(func.count())
        .select_from(LoginCode)
        .where(LoginCode.phone == phone, LoginCode.created_at > now - timedelta(hours=1))
    )
    if (sent_last_hour or 0) >= CODES_PER_PHONE_PER_HOUR:
        raise TooManyRequestsError(retry_after_seconds=3600)

    session.execute(
        update(LoginCode)
        .where(LoginCode.phone == phone, LoginCode.used_at.is_(None))
        .values(used_at=now)
    )
    code = f"{secrets.randbelow(1_000_000):06d}"
    session.add(
        LoginCode(
            phone=phone,
            code_hash=_code_hash(phone, code, settings),
            expires_at=now + CODE_LIFETIME,
            created_at=now,
        )
    )
    session.commit()
    sms.send_login_code(phone=phone, code=code)
    return RESEND_AFTER_SECONDS


def verify_login_code(
    session: Session,
    *,
    phone: str,
    code: str,
    full_name: str | None,
    remember: bool,
    settings: Settings,
) -> tuple[User, SessionTokens, bool]:
    """Sign in with the latest code texted to `phone`. A number with no account becomes a new
    buyer, once a name is given; until then the code stays valid. Returns (user, tokens,
    created)."""
    now = _now()
    login_code = session.scalar(
        for_update(
            select(LoginCode)
            .where(LoginCode.phone == phone, LoginCode.used_at.is_(None))
            .order_by(LoginCode.created_at.desc())
            .limit(1)
        )
    )
    if login_code is None or login_code.expires_at <= now:
        raise CodeInvalidError()
    if login_code.attempts >= MAX_CODE_ATTEMPTS:
        raise CodeAttemptsExceededError()
    if not hmac.compare_digest(login_code.code_hash, _code_hash(phone, code, settings)):
        login_code.attempts += 1
        session.commit()
        if login_code.attempts >= MAX_CODE_ATTEMPTS:
            raise CodeAttemptsExceededError()
        raise CodeInvalidError()

    created = False
    user = users_service.find_by_sign_in_phone(session, phone)
    if user is None:
        if not full_name:
            session.rollback()  # keeps the code usable for the follow-up request with a name
            raise NameRequiredError()
        user = users_service.create_phone_user(session, phone=phone, full_name=full_name)
        created = True
    # Admins sign in with a password and their second factor only (M10a), never by SMS.
    if users_service.get_active_user(session, user.id) is None or user.role is UserRole.ADMIN:
        session.rollback()
        raise AccountUnavailableError()
    login_code.used_at = now
    session.commit()
    return user, issue_tokens(session, user, settings, remember=remember), created


# --- Password reset by emailed link (ADR 0013) -----------------------------------------------

RESET_LIFETIME = timedelta(minutes=30)
RESETS_PER_USER_PER_HOUR = 3


class ResetLinkInvalidError(DomainError):
    status_code = 400
    code = "reset_invalid"
    title = "This reset link has expired or was already used"


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def request_password_reset(
    session: Session, email: str, settings: Settings, later: BackgroundTasks
) -> None:
    """Email a reset link if an active account uses `email`. Says nothing either way: the email
    goes out after the answer, because a slower answer would show that the account exists."""
    user = users_service.find_by_email(session, email)
    if user is None or user.is_guest or users_service.get_active_user(session, user.id) is None:
        return
    now = _now()
    recent = session.scalar(
        select(func.count())
        .select_from(PasswordReset)
        .where(
            PasswordReset.user_id == user.id, PasswordReset.created_at > now - timedelta(hours=1)
        )
    )
    if (recent or 0) >= RESETS_PER_USER_PER_HOUR:
        return
    session.execute(
        update(PasswordReset)
        .where(PasswordReset.user_id == user.id, PasswordReset.used_at.is_(None))
        .values(used_at=now)
    )
    token = secrets.token_urlsafe(32)
    session.add(
        PasswordReset(
            user_id=user.id,
            token_hash=_token_hash(token),
            expires_at=now + RESET_LIFETIME,
            created_at=now,
        )
    )
    # In the fragment, so the token never reaches a server log or a Referer header.
    link = f"{settings.web_url.rstrip('/')}/reset-password#token={token}"
    assert user.email is not None  # noqa: S101 - found by email
    later.add_task(sms.send_reset_link, email=user.email, link=link)
    session.commit()  # last: the email must not hold a database connection


def reset_password(session: Session, token: str, password: str) -> None:
    """Set a new password with a reset link's token. Every existing session ends."""
    now = _now()
    reset = session.scalar(
        for_update(select(PasswordReset).where(PasswordReset.token_hash == _token_hash(token)))
    )
    if reset is None or reset.used_at is not None or reset.expires_at <= now:
        raise ResetLinkInvalidError()
    user = users_service.get_active_user(session, reset.user_id)
    if user is None:
        raise ResetLinkInvalidError()
    _check_password(password, email=user.email, name=user.full_name)
    users_service.set_password(user, password)
    end_all_sessions(session, user.id)
    reset.used_at = now
    session.commit()


# --- Account settings (M4) -------------------------------------------------------------------


class NoPasswordError(DomainError):
    status_code = 409
    code = "no_password"
    title = "This account signs in with Google or a phone code, so it has no password to change"


class WrongPasswordError(DomainError):
    code = "wrong_password"
    title = "That is not your current password"


def current_session(
    session: Session, access_token: str, settings: Settings
) -> tuple[User, bool, uuid.UUID]:
    """The signed-in user, their "keep me logged in" choice and this browser's session."""
    return _resolve(session, access_token, "access", settings)


def check_current_password(user: User, password: str | None) -> None:
    """Accounts with a password confirm it before a sensitive change."""
    if user.password_hash is None:
        return
    if not password or not verify_password(password, user.password_hash):
        raise WrongPasswordError()


def change_password(
    session: Session, access_token: str, current: str, new: str, settings: Settings
) -> tuple[User, SessionTokens]:
    """Every other browser is signed out; this one gets new cookies on the same session."""
    user, remember, session_id = current_session(session, access_token, settings)
    if user.password_hash is None:
        raise NoPasswordError()
    if not verify_password(current, user.password_hash):
        raise WrongPasswordError()
    _check_password(new, email=user.email, name=user.full_name)
    users_service.set_password(user, new)
    session.execute(
        update(AuthSession)
        .where(
            AuthSession.user_id == user.id,
            AuthSession.id != session_id,
            AuthSession.revoked_at.is_(None),
        )
        .values(revoked_at=_now())
    )
    session.commit()
    return user, issue_tokens(session, user, settings, remember=remember, session_id=session_id)


def end_all_sessions(session: Session, user_id: uuid.UUID) -> None:
    """A new password by link, or account deletion (M4). Does not commit."""
    session.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )


# --- Two-factor sign-in for admins (M10a, ADR 0030) -------------------------------------------

RECOVERY_CODES = 10


class TwoFactorRequiredError(DomainError):
    status_code = 401
    code = "two_factor_required"
    title = "Enter the code from your authenticator app"


class TwoFactorInvalidError(DomainError):
    status_code = 401
    code = "two_factor_invalid"
    title = "That code is not right"


class TwoFactorNotAllowedError(DomainError):
    status_code = 403
    code = "two_factor_admins_only"
    title = "Two-step sign-in is for admin accounts"


class TwoFactorStateError(DomainError):
    status_code = 409
    code = "two_factor_state"
    title = "Two-step sign-in is not in that state"


@dataclass(frozen=True)
class TwoFactorSetup:
    secret: str
    otpauth_uri: str


def _two_factor(session: Session, user_id: uuid.UUID, *, lock: bool = False) -> TwoFactor | None:
    query = select(TwoFactor).where(TwoFactor.user_id == user_id)
    return session.scalar(for_update(query) if lock else query)


def two_factor_enabled(session: Session, user_id: uuid.UUID) -> bool:
    row = _two_factor(session, user_id)
    return bool(row and row.enabled_at and row.secret)


def recovery_codes_left(session: Session, user_id: uuid.UUID) -> int:
    return int(
        session.scalar(
            select(func.count())
            .select_from(RecoveryCode)
            .where(RecoveryCode.user_id == user_id, RecoveryCode.used_at.is_(None))
        )
        or 0
    )


def start_two_factor(session: Session, user: User) -> TwoFactorSetup:
    """A new secret to add to the app. Nothing changes at sign-in until it is confirmed."""
    if user.role is not UserRole.ADMIN:
        raise TwoFactorNotAllowedError()
    if two_factor_enabled(session, user.id):
        raise TwoFactorStateError()
    row = _two_factor(session, user.id, lock=True) or TwoFactor(user_id=user.id)
    row.pending_secret = totp.new_secret()
    session.add(row)
    session.commit()
    return TwoFactorSetup(
        secret=row.pending_secret,
        otpauth_uri=totp.otpauth_uri(row.pending_secret, user.email or ""),
    )


def _new_recovery_codes(session: Session, user_id: uuid.UUID) -> list[str]:
    session.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user_id))
    codes = [f"{secrets.token_hex(4)}-{secrets.token_hex(4)}" for _ in range(RECOVERY_CODES)]
    session.add_all(RecoveryCode(user_id=user_id, code_hash=hash_password(c)) for c in codes)
    return codes


def enable_two_factor(session: Session, user: User, code: str) -> list[str]:
    """Confirm the app works with one code; returns the recovery codes, shown only now."""
    row = _two_factor(session, user.id, lock=True)
    if row is None or row.pending_secret is None:
        raise TwoFactorStateError()
    step = totp.verify(row.pending_secret, code, _now().timestamp(), last_step=None)
    if step is None:
        raise TwoFactorInvalidError()
    row.secret, row.pending_secret = row.pending_secret, None
    row.enabled_at, row.last_step = _now(), step
    codes = _new_recovery_codes(session, user.id)
    session.commit()
    return codes


def _check_second_factor(session: Session, user: User, code: str | None) -> None:
    """For a user with 2FA on: an authenticator code, or an unused recovery code."""
    row = _two_factor(session, user.id, lock=True)
    if row is None or row.secret is None or row.enabled_at is None:
        return
    if not code:
        session.rollback()
        raise TwoFactorRequiredError()
    step = totp.verify(row.secret, code, _now().timestamp(), last_step=row.last_step)
    if step is not None:
        row.last_step = step
        session.commit()
        return
    candidate = code.strip().lower()
    if len(candidate) == 17 and candidate[8] == "-":
        for saved in session.scalars(
            select(RecoveryCode).where(
                RecoveryCode.user_id == user.id, RecoveryCode.used_at.is_(None)
            )
        ):
            if verify_password(candidate, saved.code_hash):
                saved.used_at = _now()
                session.commit()
                return
    session.rollback()
    raise TwoFactorInvalidError()


def disable_two_factor(session: Session, user: User, password: str, code: str) -> None:
    check_current_password(user, password)
    if not two_factor_enabled(session, user.id):
        raise TwoFactorStateError()
    _check_second_factor(session, user, code)
    session.execute(delete(TwoFactor).where(TwoFactor.user_id == user.id))
    session.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    session.commit()


def regenerate_recovery_codes(session: Session, user: User, code: str) -> list[str]:
    if not two_factor_enabled(session, user.id):
        raise TwoFactorStateError()
    _check_second_factor(session, user, code)
    codes = _new_recovery_codes(session, user.id)
    session.commit()
    return codes


# --- Phones that get order messages (ADR 0051) ------------------------------------------------


def register_phone(
    session: Session, access_token: str, installation_id: str, settings: Settings
) -> None:
    """From now on this session's phone hears about its owner's orders, and nobody else's."""
    _, _, session_id = current_session(session, access_token, settings)
    session.execute(
        update(AuthSession)
        .where(AuthSession.installation_id == installation_id, AuthSession.id != session_id)
        .values(installation_id=None)
    )
    session.execute(
        update(AuthSession)
        .where(AuthSession.id == session_id)
        .values(installation_id=installation_id)
    )
    session.commit()


def phones_of(session: Session, user_id: uuid.UUID) -> list[str]:
    """The phones on which somebody is signed in to this account right now."""
    if users_service.get_active_user(session, user_id) is None:
        return []
    found = session.scalars(
        select(AuthSession.installation_id)
        .where(
            AuthSession.user_id == user_id,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > _now(),
        )
        .order_by(AuthSession.created_at)
    )
    return [phone for phone in found if phone]


def forget_phone(session: Session, installation_id: str) -> None:
    """Firebase says that the app is no longer there. The session itself stays."""
    session.execute(
        update(AuthSession)
        .where(AuthSession.installation_id == installation_id)
        .values(installation_id=None)
    )
    session.commit()
