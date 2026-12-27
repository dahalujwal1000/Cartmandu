"""Sign in with Google (ADR 0012). Tokens are signed with a throwaway RSA key standing in for
Google's; Google is never called from the tests."""

import time
from collections.abc import Iterator
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from jwt import PyJWKClientConnectionError, PyJWKClientError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.auth import google
from app.modules.users.models import SellerVerificationStatus, User
from app.modules.users.service import UserRole, find_by_email
from tests.factories.users import make_user

API = "/api/v1"
CLIENT_ID = "test-client.apps.googleusercontent.com"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def token(key: Any = KEY, **overrides: Any) -> str:
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": "google-sub-123",
        "email": "maya.gurung@example.com",
        "email_verified": True,
        "name": "Maya Gurung",
        "iat": now,
        "exp": now + 3600,
        **overrides,
    }
    return jwt.encode({k: v for k, v in claims.items() if v is not None}, key, algorithm="RS256")


@pytest.fixture(autouse=True)
def google_setup(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setattr(google, "signing_key", lambda _token: KEY.public_key())
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


def sign_in(client: TestClient, credential: str, **body: Any) -> Any:
    return client.post(f"{API}/auth/google", json={"credential": credential, **body})


class TestConfig:
    def test_client_id_is_published(self, client: TestClient) -> None:
        assert client.get(f"{API}/auth/google/config").json() == {
            "client_id": CLIENT_ID,
            "android": False,
        }

    def test_the_app_offers_it_once_it_has_its_own_entry(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("GOOGLE_ANDROID", "true")
        get_settings.cache_clear()

        assert client.get(f"{API}/auth/google/config").json()["android"] is True

    def test_not_set_up(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
        get_settings.cache_clear()

        assert client.get(f"{API}/auth/google/config").json() == {
            "client_id": None,
            "android": False,
        }
        r = sign_in(client, token())
        assert r.status_code == 503 and r.json()["code"] == "google_not_configured"


class TestNewAccounts:
    def test_first_sign_in_creates_a_buyer_and_a_session(
        self, client: TestClient, db_session: Session
    ) -> None:
        r = sign_in(client, token())

        assert r.status_code == 200, r.text
        body = r.json()
        assert body["created"] is True
        assert body["user"]["role"] == "buyer" and body["user"]["full_name"] == "Maya Gurung"
        assert client.get(f"{API}/auth/me").json()["email"] == "maya.gurung@example.com"
        user = find_by_email(db_session, "maya.gurung@example.com")
        assert user is not None and user.google_sub == "google-sub-123"
        assert user.password_hash is None

    def test_second_sign_in_finds_the_same_account(self, client: TestClient) -> None:
        first = sign_in(client, token()).json()
        again = sign_in(client, token(email="new.address@example.com")).json()

        assert again["created"] is False and again["user"]["id"] == first["user"]["id"]

    def test_a_seller_gives_business_details_and_waits_for_verification(
        self, client: TestClient
    ) -> None:
        r = sign_in(
            client,
            token(),
            role="seller",
            business_name="Gurung Dhaka Weaves",
            pan_vat_number="600000777",
        )

        assert r.status_code == 200, r.text
        user = r.json()["user"]
        assert user["role"] == "seller"
        assert user["seller_profile"]["business_name"] == "Gurung Dhaka Weaves"
        assert user["seller_profile"]["verification_status"] == SellerVerificationStatus.PENDING

    def test_a_seller_without_business_details_is_refused(self, client: TestClient) -> None:
        assert sign_in(client, token(), role="seller").status_code == 422

    def test_name_falls_back_to_the_email(self, client: TestClient) -> None:
        r = sign_in(client, token(name=None))

        assert r.json()["user"]["full_name"] == "maya.gurung"


class TestExistingAccounts:
    def test_a_buyer_with_the_same_email_is_linked(
        self, client: TestClient, db_session: Session
    ) -> None:
        buyer = make_user(db_session, email="maya.gurung@example.com")

        r = sign_in(client, token())

        assert r.json()["created"] is False and r.json()["user"]["id"] == str(buyer.id)
        db_session.refresh(buyer)
        assert buyer.google_sub == "google-sub-123"

    def test_an_existing_buyer_asking_to_sell_just_signs_in(
        self, client: TestClient, db_session: Session
    ) -> None:
        make_user(db_session, email="maya.gurung@example.com")

        r = sign_in(
            client, token(), role="seller", business_name="Shop", pan_vat_number="600000778"
        )

        assert r.json()["user"]["role"] == "buyer" and r.json()["created"] is False

    def test_a_seller_can_use_google(self, client: TestClient, db_session: Session) -> None:
        make_user(db_session, UserRole.SELLER, email="maya.gurung@example.com")

        assert sign_in(client, token()).json()["user"]["role"] == "seller"

    @pytest.mark.parametrize("role", [UserRole.ADMIN, UserRole.RIDER])
    def test_admins_and_riders_cannot(
        self, role: UserRole, client: TestClient, db_session: Session
    ) -> None:
        user = make_user(db_session, role, email="maya.gurung@example.com")

        r = sign_in(client, token())

        assert r.status_code == 403 and r.json()["code"] == "google_not_allowed"
        db_session.refresh(user)
        assert user.google_sub is None
        assert client.get(f"{API}/auth/me").status_code == 401

    def test_an_email_linked_to_another_google_account(
        self, client: TestClient, db_session: Session
    ) -> None:
        sign_in(client, token())

        r = sign_in(client, token(sub="someone-else"))

        assert r.status_code == 403 and r.json()["code"] == "google_not_allowed"

    def test_a_disabled_account(self, client: TestClient, db_session: Session) -> None:
        user: User = make_user(db_session, email="maya.gurung@example.com")
        user.is_active = False
        db_session.commit()

        assert sign_in(client, token()).status_code == 403


class TestBadTokens:
    @pytest.mark.parametrize(
        "credential",
        [
            token(aud="someone-elses-client"),
            token(iss="https://evil.example.com"),
            token(exp=int(time.time()) - 600),
            token(key=OTHER_KEY),
            token(sub=None),
            "not-a-jwt-but-long-enough",
        ],
        ids=["audience", "issuer", "expired", "signature", "no-sub", "garbage"],
    )
    def test_refused(self, credential: str, client: TestClient, db_session: Session) -> None:
        r = sign_in(client, credential)

        assert r.status_code == 401 and r.json()["code"] == "google_token_invalid"
        assert find_by_email(db_session, "maya.gurung@example.com") is None

    def test_unverified_email(self, client: TestClient) -> None:
        r = sign_in(client, token(email_verified=False))

        assert r.status_code == 401 and r.json()["code"] == "google_email_unverified"

    def test_unknown_key_id(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        def missing(_token: str) -> Any:
            raise PyJWKClientError("Unable to find a signing key that matches")

        monkeypatch.setattr(google, "signing_key", missing)

        assert sign_in(client, token()).json()["code"] == "google_token_invalid"

    def test_google_unreachable(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        def down(_token: str) -> Any:
            raise PyJWKClientConnectionError("timed out")

        monkeypatch.setattr(google, "signing_key", down)

        r = sign_in(client, token())
        assert r.status_code == 503 and r.json()["code"] == "google_unavailable"
