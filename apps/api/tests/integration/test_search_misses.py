"""Searches with no results and admin synonyms (Nepal roadmap N3)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.service import encode_cursor
from app.modules.users.models import UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"


@pytest.fixture
def shop(db_session: Session) -> None:
    import_catalogue(
        db_session,
        [seller("SA")],
        [product("P1", name="Leather Shoes", offers=[offer("SA", 300_000, stock=4)])],
        demo_password="test-password-123",
    )


@pytest.fixture
def admin(client: TestClient, db_session: Session) -> dict[str, str]:
    login(client, make_user(db_session, UserRole.ADMIN, email="boss@example.com"))
    return csrf_headers(client)


def search(client: TestClient, q: str, **params: Any) -> list[Any]:
    r = client.get(f"{API}/products", params={"q": q, **params})
    assert r.status_code == 200, r.text
    return list(r.json()["items"])


def misses(client: TestClient) -> list[Any]:
    r = client.get(f"{API}/admin/search-misses")
    assert r.status_code == 200, r.text
    return list(r.json())


def test_counts_searches_that_find_nothing(
    client: TestClient, shop: None, admin: dict[str, str]
) -> None:
    assert search(client, "Paduka") == []
    search(client, "paduka  ")
    search(client, "shoes")  # found: not a miss

    rows = misses(client)

    assert [(m["query"], m["count"]) for m in rows] == [("paduka", 2)]


@pytest.mark.parametrize("typed", ["xshoes", "shooes"])  # looks alike; corrected
def test_a_search_that_does_not_find_its_own_words_still_counts(
    client: TestClient, shop: None, admin: dict[str, str], typed: str
) -> None:
    assert search(client, typed) != []

    assert [m["query"] for m in misses(client)] == [typed]


def test_never_stores_a_query_that_looks_like_a_phone_number(
    client: TestClient, shop: None, admin: dict[str, str]
) -> None:
    search(client, "9841234567")
    search(client, "call 98412 34567")

    assert misses(client) == []


def test_filtered_searches_and_later_pages_are_not_misses(
    client: TestClient, shop: None, admin: dict[str, str]
) -> None:
    search(client, "zzz", min_price=1)
    search(client, "zzz", cursor=encode_cursor(24))  # a later page
    assert misses(client) == []


def test_an_admin_synonym_makes_the_next_search_find_products(
    client: TestClient, db_session: Session, shop: None, admin: dict[str, str]
) -> None:
    assert search(client, "paduka") == []

    r = client.post(
        f"{API}/admin/search-synonyms",
        json={"term": "Paduka", "expands_to": ["shoes"]},
        headers=admin,
    )

    assert r.status_code == 201, r.text
    assert [p["name_en"] for p in search(client, "paduka")] == ["Leather Shoes"]
    synonyms = client.get(f"{API}/admin/search-synonyms").json()
    assert [(s["term"], s["expands_to"]) for s in synonyms] == [("paduka", ["shoes"])]
    audit = client.get(f"{API}/admin/audit-log", params={"entity_type": "search_synonym"}).json()[
        "items"
    ]
    assert [e["action"] for e in audit] == ["synonym_added"]

    deleted = client.delete(f"{API}/admin/search-synonyms/{synonyms[0]['id']}", headers=admin)
    assert deleted.status_code == 204
    assert search(client, "paduka") == []


def test_a_synonym_term_is_unique(client: TestClient, shop: None, admin: dict[str, str]) -> None:
    body = {"term": "paduka", "expands_to": ["shoes"]}
    assert client.post(f"{API}/admin/search-synonyms", json=body, headers=admin).status_code == 201
    r = client.post(f"{API}/admin/search-synonyms", json=body, headers=admin)
    assert r.status_code == 409
    assert r.json()["code"] == "synonym_exists"


def test_only_admins_see_the_report(client: TestClient, db_session: Session) -> None:
    login(client, make_user(db_session, UserRole.BUYER, email="b@example.com"))
    assert client.get(f"{API}/admin/search-misses").status_code == 403
