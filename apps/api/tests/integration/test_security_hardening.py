"""The fixes from the Phase 5 security test (ADR 0021): request guard, headers, sessions that end
at sign-out, per-user and per-account rate limits, and password strength."""

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.middleware import MAX_BODY_BYTES
from app.main import InsecureConfigError, create_app
from app.modules.admin import router as admin_router
from app.modules.auth.models import AuthSession
from app.modules.sellers import router as seller_router
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user

API = "/api/v1"
LOGIN = f"{API}/auth/login"


# --- request guard ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        f"{API}/products?category=a%00b",
        f"{API}/products?q=%00",
        f"{API}/admin/sellers?q=x%00",
    ],
)
def test_a_nul_in_the_query_is_refused_before_any_route(client: TestClient, url: str) -> None:
    response = client.get(url)
    assert response.status_code == 400
    assert response.json()["code"] == "invalid_characters"
    assert response.headers["X-Request-ID"]  # the outer layers still ran


def test_a_nul_in_a_json_body_is_refused(client: TestClient, db_session: Session) -> None:
    buyer = make_user(db_session)
    login(client, buyer)
    address = {
        "recipient_name": "Sita\u0000",
        "phone": "9800000000",
        "province": "Bagmati",
        "district": "Lalitpur",
        "municipality": "Lalitpur",
    }
    response = client.post(f"{API}/addresses", json=address, headers=csrf_headers(client))
    assert response.status_code == 400
    assert response.json()["code"] == "invalid_characters"


def test_a_raw_nul_byte_in_an_upload_is_refused(client: TestClient, db_session: Session) -> None:
    seller = make_user(db_session, UserRole.SELLER)
    login(client, seller)
    response = client.post(
        f"{API}/seller/products/import?dry_run=true",
        content=b"sku,name_en\nA-1,Kettle\x00\n",
        headers={**csrf_headers(client), "Content-Type": "text/csv"},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "invalid_characters"


def test_an_oversized_body_is_refused_by_its_declared_length(client: TestClient) -> None:
    response = client.post(
        LOGIN,
        content=b"x",
        headers={"Content-Type": "application/json", "Content-Length": str(MAX_BODY_BYTES + 1)},
    )
    assert response.status_code == 413
    assert response.json()["code"] == "payload_too_large"


def test_an_oversized_streamed_body_is_refused_while_reading(client: TestClient) -> None:
    def chunks() -> Iterator[bytes]:
        for _ in range(MAX_BODY_BYTES // 100_000 + 2):
            yield b"a" * 100_000

    response = client.post(LOGIN, content=chunks(), headers={"Content-Type": "application/json"})
    assert response.status_code == 413


def test_normal_bodies_still_reach_the_route(client: TestClient, db_session: Session) -> None:
    user = make_user(db_session)
    response = client.post(LOGIN, json={"email": user.email, "password": DEFAULT_PASSWORD})
    assert response.status_code == 200


# --- headers and docs ------------------------------------------------------------------------


def test_every_answer_carries_the_security_headers(client: TestClient) -> None:
    headers = client.get(f"{API}/health").headers
    assert headers["Content-Security-Policy"].startswith("default-src 'none'")
    assert headers["Cache-Control"] == "no-store"
    assert headers["X-Frame-Options"] == "DENY"
    assert "Strict-Transport-Security" not in headers  # only in production (HTTPS)
    assert "Content-Security-Policy" not in client.get("/api/docs").headers  # Swagger needs a CDN


@pytest.fixture
def production(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("COOKIE_SECURE", "true")
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


@pytest.mark.usefixtures("production")
def test_production_adds_hsts_and_publishes_no_docs() -> None:
    with TestClient(create_app()) as prod:
        assert prod.get(f"{API}/health").headers["Strict-Transport-Security"].startswith("max-age")
        assert prod.get("/api/docs").status_code == 404
        assert prod.get(f"{API}/openapi.json").status_code == 404


@pytest.mark.parametrize("secret", ["", "change-me-in-real-env", "short-secret"])
def test_the_api_will_not_start_with_a_guessable_jwt_secret(
    monkeypatch: pytest.MonkeyPatch, secret: str
) -> None:
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("JWT_SECRET", secret)
    get_settings.cache_clear()
    try:
        with pytest.raises(InsecureConfigError, match="JWT_SECRET"):
            create_app()
        monkeypatch.setenv("JWT_SECRET", "a-long-random-development-secret-0123456789")
        get_settings.cache_clear()
        assert create_app() is not None
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()


# --- sessions end at sign-out -----------------------------------------------------------------


def _cookies(client: TestClient) -> dict[str, str]:
    return {name: client.cookies[name] for name in ("tcn_access", "tcn_refresh", "tcn_csrf")}


def test_signing_out_ends_both_tokens_at_once(
    app: Any, client: TestClient, db_session: Session
) -> None:
    user = make_user(db_session)
    login(client, user)
    stolen = _cookies(client)
    assert client.post(f"{API}/auth/logout", headers=csrf_headers(client)).status_code == 204

    with TestClient(app) as thief:
        thief.cookies.update(stolen)
        assert thief.get(f"{API}/auth/me").status_code == 401
        refreshed = thief.post(f"{API}/auth/refresh", headers={"X-CSRF-Token": stolen["tcn_csrf"]})
        assert refreshed.status_code == 401


def test_signing_out_ends_only_that_browser(
    app: Any, client: TestClient, db_session: Session
) -> None:
    user = make_user(db_session)
    login(client, user)
    with TestClient(app) as phone:
        login(phone, user)
        client.post(f"{API}/auth/logout", headers=csrf_headers(client))
        assert phone.get(f"{API}/auth/me").status_code == 200


def test_refresh_keeps_the_session_and_old_finished_ones_are_cleared(
    client: TestClient, db_session: Session
) -> None:
    user = make_user(db_session)
    login(client, user)
    first = db_session.scalars(select(AuthSession).where(AuthSession.user_id == user.id)).all()
    assert len(first) == 1
    first_id = first[0].id
    response = client.post(f"{API}/auth/refresh", headers=csrf_headers(client))
    assert response.status_code == 200
    assert client.get(f"{API}/auth/me").status_code == 200
    db_session.expire_all()
    after = db_session.scalars(select(AuthSession).where(AuthSession.user_id == user.id)).all()
    assert [s.id for s in after] == [first_id]

    client.post(f"{API}/auth/logout", headers=csrf_headers(client))
    login(client, user)  # the signed-out session is removed when a new one starts
    db_session.expire_all()
    live = db_session.scalars(select(AuthSession).where(AuthSession.user_id == user.id)).all()
    assert len(live) == 1
    assert live[0].id != first_id
    assert live[0].revoked_at is None


def test_a_token_for_a_session_that_does_not_exist_is_refused(
    client: TestClient, db_session: Session
) -> None:
    from app.core.security import create_token

    user = make_user(db_session)
    token = create_token(
        user_id=user.id,
        role=user.role.value,
        token_version=user.token_version,
        token_type="access",
        session_id=uuid.uuid4(),
        secret=get_settings().jwt_secret,
        lifetime=timedelta(minutes=5),
    )
    client.cookies.set("tcn_access", token)
    assert client.get(f"{API}/auth/me").status_code == 401


# --- rate limits per user and per account ------------------------------------------------------


def test_guests_cannot_use_up_an_admins_allowance(
    app: Any, client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(admin_router.admin_limiter, "limit", 3)
    for _ in range(10):  # same client address, no session
        assert client.get(f"{API}/admin/overview").status_code == 401
    admin = make_user(db_session, UserRole.ADMIN)
    login(client, admin)
    statuses = [client.get(f"{API}/admin/overview").status_code for _ in range(4)]
    assert statuses == [200, 200, 200, 429]


def test_one_seller_cannot_use_up_anothers_allowance(
    app: Any, client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(seller_router.seller_limiter, "limit", 2)
    first = make_user(db_session, UserRole.SELLER)
    login(client, first)
    assert [client.get(f"{API}/seller/orders").status_code for _ in range(3)] == [200, 200, 429]
    with TestClient(app) as other:
        login(other, make_user(db_session, UserRole.SELLER))
        assert other.get(f"{API}/seller/orders").status_code == 200


def test_wrong_passwords_lock_that_account_only(client: TestClient, db_session: Session) -> None:
    victim = make_user(db_session)
    bystander = make_user(db_session)
    wrong = {"email": victim.email, "password": "not-the-password"}
    assert [client.post(LOGIN, json=wrong).status_code for _ in range(10)] == [401] * 10
    # Locked: even the right password waits, so a guesser learns nothing more.
    right = client.post(LOGIN, json={"email": victim.email.upper(), "password": DEFAULT_PASSWORD})
    assert right.status_code == 429
    assert int(right.headers["Retry-After"]) > 0
    # Same client address, different account: unaffected.
    login(client, bystander)


def test_many_accounts_from_one_address_hit_the_flood_guard(client: TestClient) -> None:
    statuses = [
        client.post(LOGIN, json={"email": f"nobody{i}@example.com", "password": "x"}).status_code
        for i in range(31)
    ]
    assert statuses[:30] == [401] * 30
    assert statuses[30] == 429


# --- password strength ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "password", ["12345678", "Password123!", "aaaaaaaa", "qwertyui", "cartmandu2026", "sitasharma9"]
)
def test_registration_refuses_easy_passwords(client: TestClient, password: str) -> None:
    response = client.post(
        f"{API}/auth/register",
        json={"email": "sitasharma@example.com", "password": password, "full_name": "Sita Sharma"},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "weak_password"


def test_a_weak_new_password_leaves_the_reset_link_usable(
    client: TestClient, db_session: Session
) -> None:
    from app.modules.auth.models import PasswordReset
    from app.modules.auth.service import _token_hash

    user = make_user(db_session)
    db_session.add(
        PasswordReset(
            user_id=user.id,
            token_hash=_token_hash("reset-token-for-the-test-0123"),
            expires_at=datetime(2100, 1, 1, tzinfo=UTC),
        )
    )
    db_session.commit()
    reset = f"{API}/auth/password/reset"
    weak = client.post(
        reset, json={"token": "reset-token-for-the-test-0123", "password": "password1"}
    )
    assert weak.status_code == 400
    assert weak.json()["code"] == "weak_password"
    strong = client.post(
        reset, json={"token": "reset-token-for-the-test-0123", "password": "teal-river-quiet-9"}
    )
    assert strong.status_code == 204
