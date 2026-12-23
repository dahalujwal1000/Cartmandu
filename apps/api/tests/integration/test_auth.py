from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.auth.cookies import ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"
REFRESH = "/api/v1/auth/refresh"
LOGOUT = "/api/v1/auth/logout"

BUYER_PAYLOAD = {
    "email": "Sita.Buyer@Example.com",
    "password": DEFAULT_PASSWORD,
    "full_name": "  Sita Buyer  ",
}


def _set_cookie_headers(response_headers: object) -> list[str]:
    return response_headers.get_list("set-cookie")  # type: ignore[attr-defined, no-any-return]


# --- registration ---------------------------------------------------------------------------


def test_register_buyer_signs_in_with_secure_cookie_flags(client: TestClient) -> None:
    response = client.post(REGISTER, json=BUYER_PAYLOAD)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["email"] == "sita.buyer@example.com"  # normalised
    assert body["full_name"] == "Sita Buyer"  # trimmed
    assert body["role"] == "buyer"
    assert body["seller_profile"] is None
    assert "password_hash" not in body

    cookies = {c.split("=", 1)[0]: c.lower() for c in _set_cookie_headers(response.headers)}
    assert "httponly" in cookies[ACCESS_COOKIE] and "samesite=lax" in cookies[ACCESS_COOKIE]
    assert "httponly" in cookies[REFRESH_COOKIE] and "path=/api/v1/auth" in cookies[REFRESH_COOKIE]
    assert "httponly" not in cookies[CSRF_COOKIE]  # must be readable by the web client

    assert client.get(ME).json()["email"] == "sita.buyer@example.com"


def test_register_seller_creates_pending_profile(client: TestClient) -> None:
    payload = {
        **BUYER_PAYLOAD,
        "role": "seller",
        "business_name": "Hamro Juta Pasal",
        "pan_vat_number": "123456789",
    }

    body = client.post(REGISTER, json=payload).json()

    assert body["role"] == "seller"
    assert body["seller_profile"] == {
        "business_name": "Hamro Juta Pasal",
        "verification_status": "pending",
        "slug": "hamro-juta-pasal",
    }


def test_seller_must_supply_business_details(client: TestClient) -> None:
    response = client.post(REGISTER, json={**BUYER_PAYLOAD, "role": "seller"})

    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_pan_must_be_nine_digits(client: TestClient) -> None:
    payload = {
        **BUYER_PAYLOAD,
        "role": "seller",
        "business_name": "Pasal",
        "pan_vat_number": "12AB",
    }

    assert client.post(REGISTER, json=payload).status_code == 422


def test_cannot_self_register_as_admin_or_rider(client: TestClient) -> None:
    for role in ("admin", "rider"):
        assert client.post(REGISTER, json={**BUYER_PAYLOAD, "role": role}).status_code == 422


def test_short_password_is_rejected(client: TestClient) -> None:
    assert client.post(REGISTER, json={**BUYER_PAYLOAD, "password": "short"}).status_code == 422


def test_duplicate_email_is_conflict_regardless_of_case(client: TestClient) -> None:
    client.post(REGISTER, json=BUYER_PAYLOAD)

    response = client.post(REGISTER, json={**BUYER_PAYLOAD, "email": "SITA.BUYER@example.com"})

    assert response.status_code == 409
    assert response.json()["code"] == "email_taken"


# --- login ----------------------------------------------------------------------------------


def test_login_is_case_insensitive_on_email(client: TestClient, db_session: Session) -> None:
    user = make_user(db_session, email="ram@example.com")

    response = client.post(LOGIN, json={"email": "RAM@example.com", "password": DEFAULT_PASSWORD})

    assert response.status_code == 200
    assert response.json()["id"] == str(user.id)


def test_wrong_password_and_unknown_email_give_the_same_error(
    client: TestClient, db_session: Session
) -> None:
    make_user(db_session, email="ram@example.com")

    wrong_password = client.post(LOGIN, json={"email": "ram@example.com", "password": "nope-nope"})
    unknown_email = client.post(LOGIN, json={"email": "nobody@example.com", "password": "x"})

    for response in (wrong_password, unknown_email):
        assert response.status_code == 401
        assert response.json()["code"] == "invalid_credentials"
    assert wrong_password.json()["detail"] == unknown_email.json()["detail"]


def test_deactivated_user_cannot_log_in(client: TestClient, db_session: Session) -> None:
    user = make_user(db_session)
    user.is_active = False
    db_session.commit()

    response = client.post(LOGIN, json={"email": user.email, "password": DEFAULT_PASSWORD})

    assert response.status_code == 401


def test_login_is_rate_limited(client: TestClient) -> None:
    bad = {"email": "nobody@example.com", "password": "x"}
    statuses = [client.post(LOGIN, json=bad).status_code for _ in range(11)]

    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429
    limited = client.post(LOGIN, json=bad)
    assert limited.json()["code"] == "rate_limited"
    assert int(limited.headers["Retry-After"]) > 0


# --- session --------------------------------------------------------------------------------


def test_me_requires_a_session(client: TestClient) -> None:
    response = client.get(ME)

    assert response.status_code == 401
    assert response.json()["code"] == "not_authenticated"


def test_tampered_access_token_is_rejected(client: TestClient, db_session: Session) -> None:
    login(client, make_user(db_session))
    client.cookies.set(ACCESS_COOKIE, client.cookies[ACCESS_COOKIE][:-2] + "xx")

    assert client.get(ME).status_code == 401


def test_bumping_token_version_signs_out_everywhere(
    client: TestClient, db_session: Session
) -> None:
    user = make_user(db_session)
    login(client, user)
    user.token_version += 1
    db_session.commit()

    assert client.get(ME).status_code == 401


def test_role_change_invalidates_existing_tokens(client: TestClient, db_session: Session) -> None:
    user = make_user(db_session)
    login(client, user)
    user.role = UserRole.RIDER
    db_session.commit()

    assert client.get(ME).status_code == 401


def test_refresh_issues_new_cookies_and_requires_csrf(
    client: TestClient, db_session: Session
) -> None:
    login(client, make_user(db_session))
    old_csrf = client.cookies[CSRF_COOKIE]

    assert client.post(REFRESH).json()["code"] == "csrf_failed"

    response = client.post(REFRESH, headers=csrf_headers(client))
    assert response.status_code == 200
    assert client.cookies[CSRF_COOKIE] != old_csrf
    assert client.get(ME).status_code == 200


def test_refresh_without_cookie_is_unauthenticated(client: TestClient) -> None:
    assert client.post(REFRESH).status_code == 401


def test_logout_clears_session(client: TestClient, db_session: Session) -> None:
    login(client, make_user(db_session))

    response = client.post(LOGOUT, headers=csrf_headers(client))

    assert response.status_code == 204
    assert ACCESS_COOKIE not in client.cookies
    assert client.get(ME).status_code == 401


def test_logout_with_session_requires_csrf(client: TestClient, db_session: Session) -> None:
    login(client, make_user(db_session))

    assert client.post(LOGOUT).status_code == 403
