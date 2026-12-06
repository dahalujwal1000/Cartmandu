"""Synthetic user factories. Emails use example.com (RFC 2606 documentation domain)."""

import itertools

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.auth.cookies import CSRF_COOKIE, CSRF_HEADER
from app.modules.users.service import SellerDetails, User, UserRole, create_user

DEFAULT_PASSWORD = "correct-horse-battery"
_counter = itertools.count(1)


def make_user(
    session: Session,
    role: UserRole = UserRole.BUYER,
    *,
    email: str | None = None,
    password: str = DEFAULT_PASSWORD,
) -> User:
    n = next(_counter)
    seller = (
        SellerDetails(f"Test Pasal {n}", f"{100000000 + n}") if role is UserRole.SELLER else None
    )
    user = create_user(
        session,
        email=email or f"{role.value}{n}@example.com",
        password=password,
        full_name=f"Test {role.value.title()} {n}",
        role=role,
        seller=seller,
    )
    session.commit()
    return user


def login(client: TestClient, user: User, password: str = DEFAULT_PASSWORD) -> None:
    assert user.email is not None
    response = client.post("/api/v1/auth/login", json={"email": user.email, "password": password})
    assert response.status_code == 200, response.text


def csrf_headers(client: TestClient) -> dict[str, str]:
    return {CSRF_HEADER: client.cookies[CSRF_COOKIE]}
