"""Admin two-step sign-in (TOTP) and admin user management (M10a)."""

import time
import uuid
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.rate_limit import reset_all_limiters
from app.modules.admin import service as admin_service
from app.modules.admin.models import AuditLog
from app.modules.auth import totp
from app.modules.auth.models import AuthSession, TwoFactor
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user

API = "/api/v1"


@pytest.fixture
def as_user(app: FastAPI, db_session: Session) -> Iterator[Callable[[User], TestClient]]:
    app.dependency_overrides[get_db] = lambda: db_session
    opened: list[TestClient] = []

    def make(user: User) -> TestClient:
        c = TestClient(app)
        c.__enter__()
        opened.append(c)
        login(c, user)
        return c

    yield make
    for c in opened:
        c.__exit__(None, None, None)
    app.dependency_overrides.clear()


@pytest.fixture
def fresh(app: FastAPI, db_session: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def now_code(session: Session, user: User, offset: int = 0) -> str:
    row = session.scalar(select(TwoFactor).where(TwoFactor.user_id == user.id))
    assert row is not None
    secret = row.secret or row.pending_secret
    assert secret is not None
    return totp.totp(totp._key(secret), time.time() + offset)


def enrol(c: TestClient, session: Session, admin: User) -> list[str]:
    setup = c.post(f"{API}/auth/2fa/setup", headers=csrf_headers(c))
    assert setup.status_code == 200, setup.text
    assert setup.json()["otpauth_uri"].startswith("otpauth://totp/Cartmandu")
    r = c.post(
        f"{API}/auth/2fa/enable", json={"code": now_code(session, admin)}, headers=csrf_headers(c)
    )
    assert r.status_code == 200, r.text
    return list(r.json()["codes"])


def sign_in(c: TestClient, user: User, code: str | None = None) -> Any:
    body: dict[str, Any] = {"email": user.email, "password": DEFAULT_PASSWORD}
    if code is not None:
        body["code"] = code
    return c.post(f"{API}/auth/login", json=body)


class TestTwoFactor:
    def test_enrol_then_sign_in_needs_the_code(
        self,
        db_session: Session,
        as_user: Callable[[User], TestClient],
        fresh: TestClient,
    ) -> None:
        admin = make_user(db_session, UserRole.ADMIN)
        c = as_user(admin)
        codes = enrol(c, db_session, admin)
        assert len(codes) == 10 and len(set(codes)) == 10
        assert c.get(f"{API}/auth/2fa").json() == {"enabled": True, "recovery_codes_left": 10}

        r = sign_in(fresh, admin)
        assert (r.status_code, r.json()["code"]) == (401, "two_factor_required")
        assert "tcn_access" not in fresh.cookies
        assert sign_in(fresh, admin, "000000").json()["code"] == "two_factor_invalid"
        # The enrolment code's step is used up; the next step's code is fresh.
        assert sign_in(fresh, admin, now_code(db_session, admin, 30)).status_code == 200

    def test_a_code_works_once(
        self, db_session: Session, as_user: Callable[[User], TestClient], fresh: TestClient
    ) -> None:
        admin = make_user(db_session, UserRole.ADMIN)
        enrol(as_user(admin), db_session, admin)
        code = now_code(db_session, admin, 30)
        assert sign_in(fresh, admin, code).status_code == 200
        assert sign_in(fresh, admin, code).json()["code"] == "two_factor_invalid"

    def test_recovery_codes_are_single_use(
        self, db_session: Session, as_user: Callable[[User], TestClient], fresh: TestClient
    ) -> None:
        admin = make_user(db_session, UserRole.ADMIN)
        codes = enrol(as_user(admin), db_session, admin)
        assert sign_in(fresh, admin, codes[0]).status_code == 200
        assert sign_in(fresh, admin, codes[0]).json()["code"] == "two_factor_invalid"
        assert sign_in(fresh, admin, codes[1].upper()).status_code == 200

    def test_wrong_codes_fill_the_account_limiter(
        self, db_session: Session, as_user: Callable[[User], TestClient], fresh: TestClient
    ) -> None:
        reset_all_limiters()
        admin = make_user(db_session, UserRole.ADMIN)
        enrol(as_user(admin), db_session, admin)
        for _ in range(10):
            assert sign_in(fresh, admin, "000000").status_code == 401
        assert sign_in(fresh, admin, now_code(db_session, admin, 30)).status_code == 429
        reset_all_limiters()

    def test_only_admins_enrol_and_setup_needs_a_valid_code(
        self, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        seller = as_user(make_user(db_session, UserRole.SELLER))
        assert seller.post(f"{API}/auth/2fa/setup", headers=csrf_headers(seller)).status_code == 403
        admin = make_user(db_session, UserRole.ADMIN)
        c = as_user(admin)
        c.post(f"{API}/auth/2fa/setup", headers=csrf_headers(c))
        r = c.post(f"{API}/auth/2fa/enable", json={"code": "123456"}, headers=csrf_headers(c))
        assert r.json()["code"] == "two_factor_invalid"
        assert c.get(f"{API}/auth/2fa").json()["enabled"] is False

    def test_disable_needs_password_and_code(
        self, db_session: Session, as_user: Callable[[User], TestClient], fresh: TestClient
    ) -> None:
        admin = make_user(db_session, UserRole.ADMIN)
        c = as_user(admin)
        codes = enrol(c, db_session, admin)
        url = f"{API}/auth/2fa/disable"
        wrong = c.post(
            url, json={"password": "nope-nope", "code": codes[0]}, headers=csrf_headers(c)
        )
        assert wrong.status_code == 400
        ok = c.post(
            url, json={"password": DEFAULT_PASSWORD, "code": codes[0]}, headers=csrf_headers(c)
        )
        assert ok.status_code == 204
        assert sign_in(fresh, admin).status_code == 200


class TestAdminUsers:
    def test_search_and_filter(
        self, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        admin = make_user(db_session, UserRole.ADMIN)
        seller = make_user(db_session, UserRole.SELLER)
        c = as_user(admin)
        page = c.get(f"{API}/admin/users", params={"role": "seller"}).json()
        assert str(seller.id) in {i["id"] for i in page["items"]}
        assert {i["role"] for i in page["items"]} == {"seller"}
        found = c.get(f"{API}/admin/users", params={"q": str(seller.email)[:8]}).json()["items"]
        assert str(seller.id) in {i["id"] for i in found}

    def test_deactivate_signs_out_and_blocks_login(
        self,
        db_session: Session,
        as_user: Callable[[User], TestClient],
        fresh: TestClient,
    ) -> None:
        admin = make_user(db_session, UserRole.ADMIN)
        buyer = make_user(db_session, UserRole.BUYER)
        their = as_user(buyer)
        c = as_user(admin)
        url = f"{API}/admin/users/{buyer.id}/deactivate"
        assert c.post(url, json={}, headers=csrf_headers(c)).status_code == 422
        r = c.post(url, json={"reason": "Abusive messages"}, headers=csrf_headers(c))
        assert r.status_code == 200 and r.json()["is_active"] is False
        assert their.get(f"{API}/auth/me").status_code == 401
        assert sign_in(fresh, buyer).status_code == 401
        open_sessions = db_session.scalars(
            select(AuthSession).where(
                AuthSession.user_id == buyer.id, AuthSession.revoked_at.is_(None)
            )
        ).all()
        assert open_sessions == []

        back = c.post(
            f"{API}/admin/users/{buyer.id}/reactivate",
            json={"reason": "Appeal accepted"},
            headers=csrf_headers(c),
        )
        assert back.json()["is_active"] is True
        assert sign_in(fresh, buyer).status_code == 200
        actions = list(db_session.scalars(select(AuditLog.action).order_by(AuditLog.created_at)))
        assert actions[-2:] == ["user_deactivate", "user_reactivate"]

    def test_not_yourself_and_not_the_last_admin(
        self, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        for other in db_session.scalars(select(User).where(User.role == UserRole.ADMIN)):
            other.is_active = False  # leave exactly one active admin
        db_session.commit()
        admin = make_user(db_session, UserRole.ADMIN)
        c = as_user(admin)
        me = c.post(
            f"{API}/admin/users/{admin.id}/deactivate",
            json={"reason": "Testing"},
            headers=csrf_headers(c),
        )
        assert me.json()["code"] == "cannot_deactivate_self"
        # Through the API the caller is always another active admin, so the last-admin guard is
        # a backstop (for example a concurrent deactivation); check it on the service.
        with pytest.raises(admin_service.LastAdminError):
            admin_service.set_user_active(db_session, uuid.uuid4(), admin.id, False, reason="x")
        second = make_user(db_session, UserRole.ADMIN)
        r = c.post(
            f"{API}/admin/users/{second.id}/deactivate",
            json={"reason": "Left the team"},
            headers=csrf_headers(c),
        )
        assert r.status_code == 200 and r.json()["is_active"] is False

    def test_only_admins(self, db_session: Session, as_user: Callable[[User], TestClient]) -> None:
        seller = as_user(make_user(db_session, UserRole.SELLER))
        assert seller.get(f"{API}/admin/users").status_code == 403
