"""Sessions of the Android app (ADR 0051): they travel in headers, and never mix with cookies."""

import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.auth.cookies import ACCESS_COOKIE, REFRESH_COOKIE
from app.modules.auth.models import AuthSession
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user
from tests.integration.test_cart import add, lines, offers

__all__ = ["offers"]  # the fixture of the cart tests

API = "/api/v1"
IN_APP = {"X-Session": "header"}
TOKENS = ("X-Access-Token", "X-Refresh-Token")


def bearer(token: str) -> dict[str, str]:
    return {**IN_APP, "Authorization": f"Bearer {token}"}


def app_login(client: TestClient, email: str | None) -> dict[str, str]:
    """The access and refresh token of a new session."""
    response = client.post(
        f"{API}/auth/login", json={"email": email, "password": DEFAULT_PASSWORD}, headers=IN_APP
    )
    assert response.status_code == 200, response.text
    return {"access": response.headers[TOKENS[0]], "refresh": response.headers[TOKENS[1]]}


def ends_in_days(session: Session) -> int:
    end = session.scalars(select(AuthSession.expires_at)).one()
    return round((end - datetime.now(UTC)) / timedelta(days=1))


class TestSignIn:
    def test_tokens_come_in_headers_and_no_cookie_is_set(self, client: TestClient) -> None:
        body = {"email": "sita@example.com", "password": DEFAULT_PASSWORD, "full_name": "Sita K"}

        response = client.post(f"{API}/auth/register", json=body, headers=IN_APP)

        assert response.status_code == 201, response.text
        assert "set-cookie" not in response.headers
        assert response.headers["Cache-Control"] == "no-store"
        me = client.get(f"{API}/auth/me", headers=bearer(response.headers["X-Access-Token"]))
        assert me.json()["email"] == "sita@example.com"

    def test_the_website_gets_cookies_and_no_tokens_in_headers(
        self, client: TestClient, db_session: Session
    ) -> None:
        user = make_user(db_session)

        response = client.post(
            f"{API}/auth/login", json={"email": user.email, "password": DEFAULT_PASSWORD}
        )

        assert not any(name in response.headers for name in TOKENS)
        assert client.cookies[ACCESS_COOKIE]

    def test_lasts_30_days_after_the_last_use_and_7_on_the_website(
        self, client: TestClient, db_session: Session
    ) -> None:
        user = make_user(db_session)
        tokens = app_login(client, user.email)
        assert ends_in_days(db_session) == 30

        client.post(f"{API}/auth/refresh", headers=bearer(tokens["refresh"]))
        assert ends_in_days(db_session) == 30

        client.post(f"{API}/auth/logout", headers=bearer(tokens["refresh"]))
        login(client, user)
        assert ends_in_days(db_session) == 7


class TestUse:
    def test_changes_need_no_csrf_token(self, client: TestClient, db_session: Session) -> None:
        """Another website cannot send these headers, so there is nothing to forge."""
        access = app_login(client, make_user(db_session).email)["access"]

        response = client.patch(
            f"{API}/auth/me", json={"full_name": "New Name"}, headers=bearer(access)
        )

        assert response.status_code == 200, response.text
        assert response.json()["full_name"] == "New Name"

    def test_other_websites_may_not_send_the_headers(self, client: TestClient) -> None:
        for header in ("authorization", "x-session", "x-cart-token"):
            response = client.options(
                f"{API}/cart/items",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": header,
                },
            )
            assert response.status_code == 400, header

    @pytest.mark.parametrize("value", ["", "Bearer", "Bearer nonsense", "Basic c2l0YTpzaXRh"])
    def test_nonsense_is_refused(self, client: TestClient, value: str) -> None:
        headers = {**IN_APP, "Authorization": value}
        assert client.get(f"{API}/auth/me", headers=headers).status_code == 401
        assert client.post(f"{API}/auth/refresh", headers=headers).status_code == 401

    def test_roles_count_as_on_the_website(self, client: TestClient, db_session: Session) -> None:
        buyer = app_login(client, make_user(db_session).email)["access"]
        seller = app_login(client, make_user(db_session, UserRole.SELLER).email)["access"]

        assert client.get(f"{API}/seller/orders", headers=bearer(buyer)).status_code == 403
        assert client.get(f"{API}/admin/orders", headers=bearer(seller)).status_code == 403
        assert client.get(f"{API}/cart", headers=bearer(seller)).json()["code"] == "buyers_only"


class TestNeverMixed:
    """A script that got into the website could send headers. It must not get tokens for them."""

    def test_a_cookie_session_never_gets_its_tokens_in_a_header(
        self, client: TestClient, db_session: Session
    ) -> None:
        login(client, make_user(db_session))
        headers = {**IN_APP, **csrf_headers(client)}
        change = {"current_password": DEFAULT_PASSWORD, "new_password": "another-horse-battery"}

        for response in (
            client.get(f"{API}/auth/me", headers=headers),
            client.post(f"{API}/auth/refresh", headers=headers),
            client.post(f"{API}/auth/password/change", json=change, headers=headers),
        ):
            assert response.status_code == 401
            assert not any(name in response.headers for name in TOKENS)

    def test_a_token_without_the_mark_counts_for_nothing(
        self, client: TestClient, db_session: Session
    ) -> None:
        access = app_login(client, make_user(db_session).email)["access"]
        response = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {access}"})
        assert response.status_code == 401

    def test_the_header_decides_when_both_are_there(
        self, client: TestClient, db_session: Session
    ) -> None:
        in_browser, in_app = make_user(db_session), make_user(db_session)
        login(client, in_browser)
        access = app_login(client, in_app.email)["access"]

        assert client.get(f"{API}/auth/me", headers=bearer(access)).json()["email"] == in_app.email
        assert client.get(f"{API}/auth/me").json()["email"] == in_browser.email


class TestRefreshAndEnd:
    def test_refresh_needs_the_refresh_token_and_answers_in_headers(
        self, client: TestClient, db_session: Session
    ) -> None:
        tokens = app_login(client, make_user(db_session).email)

        wrong = client.post(f"{API}/auth/refresh", headers=bearer(tokens["access"]))
        assert wrong.status_code == 401
        right = client.post(f"{API}/auth/refresh", headers=bearer(tokens["refresh"]))
        assert right.status_code == 200
        assert "set-cookie" not in right.headers
        me = client.get(f"{API}/auth/me", headers=bearer(right.headers["X-Access-Token"]))
        assert me.status_code == 200

    def test_a_new_password_answers_in_headers_and_ends_other_sessions(
        self, client: TestClient, db_session: Session
    ) -> None:
        user = make_user(db_session)
        other = app_login(client, user.email)["access"]
        mine = app_login(client, user.email)["access"]
        change = {"current_password": DEFAULT_PASSWORD, "new_password": "another-horse-battery"}

        response = client.post(f"{API}/auth/password/change", json=change, headers=bearer(mine))

        assert response.status_code == 200, response.text
        assert "set-cookie" not in response.headers
        new = response.headers["X-Access-Token"]
        assert client.get(f"{API}/auth/me", headers=bearer(new)).status_code == 200
        assert client.get(f"{API}/auth/me", headers=bearer(other)).status_code == 401

    @pytest.mark.parametrize("which", ["access", "refresh"])
    def test_sign_out_works_with_either_token(
        self, client: TestClient, db_session: Session, which: str
    ) -> None:
        """The access token ends after half an hour; signing out must still work then."""
        tokens = app_login(client, make_user(db_session).email)

        response = client.post(f"{API}/auth/logout", headers=bearer(tokens[which]))

        assert response.status_code == 204
        assert "set-cookie" not in response.headers
        for token in tokens.values():
            assert client.get(f"{API}/auth/me", headers=bearer(token)).status_code == 401
        again = client.post(f"{API}/auth/refresh", headers=bearer(tokens["refresh"]))
        assert again.status_code == 401

    def test_signing_out_of_the_app_leaves_the_browser_signed_in(
        self, client: TestClient, db_session: Session
    ) -> None:
        user = make_user(db_session)
        login(client, user)
        access = app_login(client, user.email)["access"]

        client.post(f"{API}/auth/logout", headers=bearer(access))

        assert client.cookies[REFRESH_COOKIE]
        assert client.get(f"{API}/auth/me").status_code == 200


class TestGuestCart:
    def test_the_cart_token_travels_in_a_header(
        self, client: TestClient, offers: dict[str, Any]
    ) -> None:
        first = add(client, offers["A1"], **IN_APP)
        assert first.status_code == 201, first.text
        assert "set-cookie" not in first.headers
        cart = {**IN_APP, "X-Cart-Token": first.headers["X-Cart-Token"]}

        second = add(client, offers["B1"], 2, **cart)

        assert "X-Cart-Token" not in second.headers  # still the same one
        body = client.get(f"{API}/cart", headers=cart).json()
        assert lines(body) == {"Alpha Shoes": 1, "Charlie Tea": 2}
        assert lines(client.get(f"{API}/cart", headers=IN_APP).json()) == {}

    def test_it_joins_the_account_after_signing_in(
        self, client: TestClient, db_session: Session, offers: dict[str, Any]
    ) -> None:
        cart = add(client, offers["A1"], **IN_APP).headers["X-Cart-Token"]
        access = app_login(client, make_user(db_session).email)["access"]

        joined = client.get(f"{API}/cart", headers={**bearer(access), "X-Cart-Token": cart})

        assert lines(joined.json()) == {"Alpha Shoes": 1}
        assert joined.headers["X-Cart-Token"] == ""  # the app forgets it
        assert lines(client.get(f"{API}/cart", headers=bearer(access)).json()) == {"Alpha Shoes": 1}

    def test_a_cart_of_the_browser_is_not_the_apps(
        self, client: TestClient, offers: dict[str, Any]
    ) -> None:
        add(client, offers["A1"])
        assert lines(client.get(f"{API}/cart", headers=IN_APP).json()) == {}
        assert lines(client.get(f"{API}/cart").json()) == {"Alpha Shoes": 1}


def test_the_server_names_the_oldest_app_that_still_works_and_the_newest(
    client: TestClient,
) -> None:
    site = client.get(f"{API}/site/policies").json()
    build = (Path(__file__).parents[4] / "apps/android/app/build.gradle.kts").read_text()
    newest = re.search(r"versionCode = (\d+)", build)

    assert newest is not None
    # Otherwise nobody hears of the new version, or people look for one that doesn't exist.
    assert site["app_newest_version"] == int(newest[1])
    assert 1 <= site["app_oldest_version"] <= site["app_newest_version"]
