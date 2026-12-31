"""Sign in with a mobile number and SMS code, "keep me logged in", password reset (ADR 0013)."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import BackgroundTasks
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import email as email_module
from app.core.config import get_settings
from app.modules.auth import service as auth_service
from app.modules.auth.cookies import REFRESH_COOKIE
from app.modules.auth.models import LoginCode, PasswordReset
from app.modules.users.service import User, UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, make_user

API = "/api/v1"
PHONE = "9841000001"


class Outbox:
    """Captures what the SMS/email stand-in would send."""

    def __init__(self) -> None:
        self.codes: list[tuple[str, str]] = []
        self.links: list[tuple[str, str]] = []

    def send_login_code(self, *, phone: str, code: str) -> None:
        self.codes.append((phone, code))

    def send_reset_link(self, *, email: str, link: str) -> None:
        self.links.append((email, link))

    def last_code(self) -> str:
        return self.codes[-1][1]

    def last_token(self) -> str:
        return self.links[-1][1].split("#token=", 1)[1]


class Clock:
    def __init__(self) -> None:
        self.now = datetime.now(UTC)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **kwargs: float) -> None:
        self.now += timedelta(**kwargs)


@pytest.fixture
def outbox(monkeypatch: pytest.MonkeyPatch) -> Iterator[Outbox]:
    box = Outbox()
    monkeypatch.setattr(auth_service, "sms", box)
    yield box


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    c = Clock()
    monkeypatch.setattr(auth_service, "_now", c)
    return c


def request_code(client: TestClient, phone: str = PHONE) -> Any:
    return client.post(f"{API}/auth/otp/request", json={"phone": phone})


def verify(client: TestClient, code: str, phone: str = PHONE, **body: Any) -> Any:
    return client.post(f"{API}/auth/otp/verify", json={"phone": phone, "code": code, **body})


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


class TestRequestCode:
    def test_texts_a_six_digit_code(self, client: TestClient, outbox: Outbox, clock: Clock) -> None:
        r = request_code(client)

        assert r.status_code == 202, r.text
        assert r.json() == {"resend_after": 30}
        assert outbox.codes[0][0] == PHONE
        assert outbox.last_code().isdigit() and len(outbox.last_code()) == 6

    def test_stores_only_a_hash(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)

        stored = db_session.scalars(select(LoginCode)).all()
        assert len(stored) == 1
        assert outbox.last_code() not in stored[0].code_hash

    @pytest.mark.parametrize("phone", ["98410000", "8841000001", "+9779841000001", "98410000ab"])
    def test_refuses_numbers_that_are_not_nepali_mobiles(
        self, client: TestClient, outbox: Outbox, phone: str
    ) -> None:
        assert request_code(client, phone).status_code == 422
        assert outbox.codes == []

    def test_resend_waits_30_seconds(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        clock.advance(seconds=10)

        early = request_code(client)
        clock.advance(seconds=21)
        later = request_code(client)

        assert early.status_code == 429
        assert early.headers["Retry-After"] == "20"
        assert later.status_code == 202
        assert len(outbox.codes) == 2

    def test_at_most_five_codes_an_hour_per_number(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        for _ in range(5):
            assert request_code(client).status_code == 202
            clock.advance(seconds=31)

        assert request_code(client).status_code == 429
        clock.advance(hours=1)
        assert request_code(client).status_code == 202

    def test_a_new_code_replaces_the_old_one(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        first = outbox.last_code()
        clock.advance(seconds=31)
        request_code(client)

        if first != outbox.last_code():
            assert verify(client, first, full_name="Maya Gurung").status_code == 400
        assert verify(client, outbox.last_code(), full_name="Maya Gurung").status_code == 200


class TestVerify:
    def test_a_new_number_asks_for_a_name_then_creates_a_buyer(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        code = outbox.last_code()

        first = verify(client, code)
        second = verify(client, code, full_name="  Maya   Gurung ")

        assert first.status_code == 422
        assert first.json()["code"] == "name_required"
        assert second.status_code == 200, second.text
        body = second.json()
        assert body["is_new"] is True
        assert body["user"]["role"] == "buyer"
        assert body["user"]["email"] is None
        user = db_session.scalar(select(User).where(User.sign_in_phone == PHONE))
        assert user is not None and user.phone == PHONE and user.password_hash is None
        assert client.get(f"{API}/auth/me").json()["id"] == body["user"]["id"]

    def test_an_existing_number_signs_in(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        created = verify(client, outbox.last_code(), full_name="Maya Gurung").json()
        client.cookies.clear()
        clock.advance(seconds=31)
        request_code(client)

        r = verify(client, outbox.last_code())

        assert r.status_code == 200
        assert r.json() == {"user": created["user"], "is_new": False}

    def test_a_code_works_once(self, client: TestClient, outbox: Outbox, clock: Clock) -> None:
        request_code(client)
        code = outbox.last_code()
        assert verify(client, code, full_name="Maya Gurung").status_code == 200

        again = verify(client, code)

        assert again.status_code == 400
        assert again.json()["code"] == "code_invalid"

    def test_a_code_expires_after_five_minutes(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        clock.advance(minutes=5, seconds=1)

        assert verify(client, outbox.last_code(), full_name="Maya Gurung").status_code == 400

    def test_five_wrong_tries_end_the_code(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        code = outbox.last_code()

        answers = [verify(client, wrong(code)).json()["code"] for _ in range(5)]
        right_too_late = verify(client, code, full_name="Maya Gurung")

        assert answers == ["code_invalid"] * 4 + ["code_attempts_exceeded"]
        assert right_too_late.status_code == 429
        assert right_too_late.json()["code"] == "code_attempts_exceeded"

    def test_no_code_was_sent(self, client: TestClient) -> None:
        assert verify(client, "123456").json()["code"] == "code_invalid"

    def test_another_numbers_code_does_not_work(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client, "9841000002")

        r = verify(client, outbox.last_code(), phone=PHONE, full_name="Maya Gurung")

        assert r.status_code == 400

    def test_a_disabled_account_cannot_sign_in(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)
        verify(client, outbox.last_code(), full_name="Maya Gurung")
        user = db_session.scalar(select(User).where(User.sign_in_phone == PHONE))
        assert user is not None
        user.is_active = False
        db_session.commit()
        client.cookies.clear()
        clock.advance(seconds=31)
        request_code(client)

        r = verify(client, outbox.last_code())

        assert r.status_code == 403
        assert r.json()["code"] == "account_unavailable"

    def test_a_contact_phone_alone_does_not_sign_in(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        """A phone typed at checkout was never proven, so it opens no account."""
        other = make_user(db_session)
        other.phone = PHONE
        db_session.commit()
        request_code(client)

        r = verify(client, outbox.last_code())

        assert r.json()["code"] == "name_required"


class TestRememberMe:
    def test_unticked_gives_cookies_that_end_with_the_browser(
        self, client: TestClient, db_session: Session
    ) -> None:
        user = make_user(db_session)

        r = client.post(
            f"{API}/auth/login",
            json={"email": user.email, "password": DEFAULT_PASSWORD, "remember": False},
        )

        cookies = r.headers.get_list("set-cookie")
        assert len(cookies) == 3
        assert all("Max-Age" not in c and "expires" not in c.lower() for c in cookies)

    def test_ticked_by_default_lasts(self, client: TestClient, db_session: Session) -> None:
        user = make_user(db_session)

        r = client.post(
            f"{API}/auth/login", json={"email": user.email, "password": DEFAULT_PASSWORD}
        )

        assert all("Max-Age" in c for c in r.headers.get_list("set-cookie"))

    def test_refresh_keeps_the_choice(self, client: TestClient, db_session: Session) -> None:
        user = make_user(db_session)
        client.post(
            f"{API}/auth/login",
            json={"email": user.email, "password": DEFAULT_PASSWORD, "remember": False},
        )
        assert client.cookies.get(REFRESH_COOKIE)

        r = client.post(f"{API}/auth/refresh", headers=csrf_headers(client))

        assert r.status_code == 200
        assert all("Max-Age" not in c for c in r.headers.get_list("set-cookie"))

    def test_phone_sign_in_honours_it(
        self, client: TestClient, outbox: Outbox, clock: Clock
    ) -> None:
        request_code(client)

        r = verify(client, outbox.last_code(), full_name="Maya Gurung", remember=False)

        assert all("Max-Age" not in c for c in r.headers.get_list("set-cookie"))


class TestPasswordReset:
    def forgot(self, client: TestClient, email: str) -> Any:
        return client.post(f"{API}/auth/password/forgot", json={"email": email})

    def test_emails_a_link_and_the_new_password_works(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        user = make_user(db_session, email="sita@example.com")

        assert self.forgot(client, "Sita@Example.com").status_code == 202
        email, link = outbox.links[0]
        assert email == "sita@example.com"
        assert link.startswith("http://localhost:5173/reset-password#token=")
        r = client.post(
            f"{API}/auth/password/reset",
            json={"token": outbox.last_token(), "password": "a-brand-new-secret"},
        )

        assert r.status_code == 204
        old = client.post(
            f"{API}/auth/login", json={"email": user.email, "password": DEFAULT_PASSWORD}
        )
        new = client.post(
            f"{API}/auth/login", json={"email": user.email, "password": "a-brand-new-secret"}
        )
        assert old.status_code == 401
        assert new.status_code == 200

    def test_same_answer_for_an_unknown_email(self, client: TestClient, outbox: Outbox) -> None:
        r = self.forgot(client, "nobody@example.com")

        assert r.status_code == 202
        assert outbox.links == []

    def test_the_email_waits_until_the_answer_is_out(
        self, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        # A slower answer would show that the account exists.
        user = make_user(db_session, email="sita@example.com")
        later = BackgroundTasks()

        auth_service.request_password_reset(db_session, user.email or "", get_settings(), later)

        assert outbox.links == []
        assert len(later.tasks) == 1

    def test_the_answer_is_the_same_when_the_email_cannot_be_sent(
        self, client: TestClient, db_session: Session, clock: Clock, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        make_user(db_session, email="sita@gmail.com")
        tried: list[str] = []

        def refuse(url: str, headers: dict[str, str], body: bytes) -> tuple[int, Any]:
            tried.append(url)
            raise OSError("down")

        monkeypatch.setattr(email_module, "post_json", refuse)
        monkeypatch.setattr(get_settings(), "email_sender", "resend")

        known = self.forgot(client, "sita@gmail.com")
        unknown = self.forgot(client, "nobody@gmail.com")

        assert (known.status_code, known.content) == (unknown.status_code, unknown.content)
        assert len(tried) == 1

    def test_stores_only_a_hash(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        make_user(db_session, email="sita@example.com")
        self.forgot(client, "sita@example.com")

        stored = db_session.scalars(select(PasswordReset)).one()
        assert outbox.last_token() not in stored.token_hash

    def test_a_link_works_once(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        make_user(db_session, email="sita@example.com")
        self.forgot(client, "sita@example.com")
        body = {"token": outbox.last_token(), "password": "a-brand-new-secret"}

        assert client.post(f"{API}/auth/password/reset", json=body).status_code == 204
        again = client.post(f"{API}/auth/password/reset", json=body)

        assert again.status_code == 400
        assert again.json()["code"] == "reset_invalid"

    def test_a_link_expires_after_30_minutes(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        make_user(db_session, email="sita@example.com")
        self.forgot(client, "sita@example.com")
        clock.advance(minutes=31)

        r = client.post(
            f"{API}/auth/password/reset",
            json={"token": outbox.last_token(), "password": "a-brand-new-secret"},
        )

        assert r.status_code == 400

    def test_a_newer_link_replaces_the_older(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        make_user(db_session, email="sita@example.com")
        self.forgot(client, "sita@example.com")
        first = outbox.last_token()
        self.forgot(client, "sita@example.com")

        r = client.post(
            f"{API}/auth/password/reset", json={"token": first, "password": "a-brand-new-secret"}
        )

        assert r.status_code == 400

    def test_signs_out_every_device(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        user = make_user(db_session, email="sita@example.com")
        client.post(f"{API}/auth/login", json={"email": user.email, "password": DEFAULT_PASSWORD})
        assert client.get(f"{API}/auth/me").status_code == 200
        self.forgot(client, "sita@example.com")

        client.post(
            f"{API}/auth/password/reset",
            json={"token": outbox.last_token(), "password": "a-brand-new-secret"},
        )

        assert client.get(f"{API}/auth/me").status_code == 401

    def test_at_most_three_links_an_hour(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        make_user(db_session, email="sita@example.com")

        for _ in range(4):
            assert self.forgot(client, "sita@example.com").status_code == 202

        assert len(outbox.links) == 3

    def test_lets_a_google_only_account_set_a_password(
        self, client: TestClient, db_session: Session, outbox: Outbox, clock: Clock
    ) -> None:
        user = make_user(db_session, UserRole.BUYER, email="maya@example.com")
        user.password_hash = None
        db_session.commit()
        self.forgot(client, "maya@example.com")

        r = client.post(
            f"{API}/auth/password/reset",
            json={"token": outbox.last_token(), "password": "a-brand-new-secret"},
        )

        assert r.status_code == 204

    def test_short_passwords_are_refused(self, client: TestClient) -> None:
        r = client.post(f"{API}/auth/password/reset", json={"token": "x" * 43, "password": "short"})
        assert r.status_code == 422
