# ruff: noqa: F811 (the as_user fixture is shared from test_reviews)
"""Category pages and admin categories (Nepal roadmap N10)."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.users.models import User, UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user  # noqa: F401

API = "/api/v1"


@pytest.fixture
def catalogue(db_session: Session) -> None:
    """Men's Fashion > Footwear holds one product; Kitchen > Kettles holds another."""
    import_catalogue(
        db_session,
        [seller("SA")],
        [
            product("C1", offers=[offer("SA", 200_000)], name="Trail Shoe"),
            product(
                "C2",
                offers=[offer("SA", 150_000)],
                category="Kitchen",
                subcategory="Kettles",
                name="Steel Kettle",
            ),
        ],
        demo_password="test-password-123",
    )


@pytest.fixture
def admin(db_session: Session, as_user: Callable[[User], TestClient]) -> TestClient:
    return as_user(make_user(db_session, UserRole.ADMIN))


def admin_row(admin: TestClient, slug: str) -> dict[str, Any]:
    rows = admin.get(f"{API}/admin/categories").json()
    return next(r for r in rows if r["slug"] == slug)


def tree_slugs(client: TestClient) -> list[str]:
    return [
        s
        for top in client.get(f"{API}/categories").json()
        for s in [top["slug"], *(c["slug"] for c in top["children"])]
    ]


def test_a_category_page_has_its_subcategories_and_parent(
    client: TestClient, catalogue: None
) -> None:
    top = client.get(f"{API}/categories/mens-fashion").json()
    sub = client.get(f"{API}/categories/mens-fashion-footwear").json()

    assert top["category"]["name_en"] == "Men's Fashion"
    assert [c["slug"] for c in top["category"]["children"]] == ["mens-fashion-footwear"]
    assert top["parent"] is None
    assert sub["parent"]["slug"] == "mens-fashion"


def test_an_unknown_category_is_404(client: TestClient, catalogue: None) -> None:
    r = client.get(f"{API}/categories/no-such-thing")

    assert r.status_code == 404
    assert r.json()["code"] == "category_not_found"


def test_a_hidden_category_leaves_navigation_and_filters_but_its_products_stay(
    client: TestClient, admin: TestClient, catalogue: None
) -> None:
    kitchen = admin_row(admin, "kitchen")

    r = admin.patch(
        f"{API}/admin/categories/{kitchen['id']}",
        json={"is_hidden": True},
        headers=csrf_headers(admin),
    )

    assert r.status_code == 200, r.text
    assert "kitchen" not in tree_slugs(client) and "kitchen-kettles" not in tree_slugs(client)
    assert client.get(f"{API}/categories/kitchen").status_code == 404
    assert client.get(f"{API}/categories/kitchen-kettles").status_code == 404
    assert client.get(f"{API}/products", params={"category": "kitchen"}).status_code == 404
    assert client.get(f"{API}/products/product-c2").status_code == 200
    names = [
        p["name_en"] for p in client.get(f"{API}/products", params={"q": "kettle"}).json()["items"]
    ]
    assert names == ["Steel Kettle"]


def test_admins_rename_and_reorder_categories_and_it_is_audited(
    client: TestClient, admin: TestClient, catalogue: None
) -> None:
    kitchen = admin_row(admin, "kitchen")
    fashion = admin_row(admin, "mens-fashion")

    r = admin.patch(
        f"{API}/admin/categories/{kitchen['id']}",
        json={"name_en": "Kitchen & Dining", "name_ne": "भान्सा"},
        headers=csrf_headers(admin),
    )
    assert r.status_code == 200, r.text
    r = admin.post(
        f"{API}/admin/categories/reorder",
        json={"ids": [kitchen["id"], fashion["id"]]},
        headers=csrf_headers(admin),
    )
    assert r.status_code == 200, r.text

    tops = client.get(f"{API}/categories").json()
    assert [(t["slug"], t["name_en"], t["name_ne"]) for t in tops][:2] == [
        ("kitchen", "Kitchen & Dining", "भान्सा"),
        ("mens-fashion", "Men's Fashion", None),
    ]
    actions = [
        e["action"]
        for e in admin.get(f"{API}/admin/audit-log", params={"entity_type": "category"}).json()[
            "items"
        ]
    ]
    assert sorted(actions) == ["category_reordered", "category_updated"]


def test_admins_create_a_subcategory_and_a_taken_slug_is_409(
    client: TestClient, admin: TestClient, catalogue: None
) -> None:
    body = {"name_en": "Rice Cookers", "name_ne": None, "parent_slug": "kitchen"}

    r = admin.post(f"{API}/admin/categories", json=body, headers=csrf_headers(admin))
    again = admin.post(f"{API}/admin/categories", json=body, headers=csrf_headers(admin))

    assert r.status_code == 201, r.text
    assert r.json()["slug"] == "kitchen-rice-cookers"
    assert "kitchen-rice-cookers" in tree_slugs(client)
    assert again.status_code == 409
    assert again.json()["code"] == "category_slug_taken"


def test_a_category_with_products_cannot_be_deleted_but_an_empty_one_can(
    client: TestClient, admin: TestClient, catalogue: None
) -> None:
    kettles = admin_row(admin, "kitchen-kettles")
    created = admin.post(
        f"{API}/admin/categories",
        json={"name_en": "Rice Cookers", "name_ne": None, "parent_slug": "kitchen"},
        headers=csrf_headers(admin),
    ).json()

    in_use = admin.delete(f"{API}/admin/categories/{kettles['id']}", headers=csrf_headers(admin))
    empty = admin.delete(f"{API}/admin/categories/{created['id']}", headers=csrf_headers(admin))

    assert in_use.status_code == 409
    assert in_use.json()["code"] == "category_in_use"
    assert empty.status_code == 204
    assert "kitchen-rice-cookers" not in tree_slugs(client)


def test_a_top_category_with_subcategories_cannot_be_deleted(
    admin: TestClient, catalogue: None
) -> None:
    kitchen = admin_row(admin, "kitchen")

    r = admin.delete(f"{API}/admin/categories/{kitchen['id']}", headers=csrf_headers(admin))

    assert r.status_code == 409


def test_the_admin_list_shows_hidden_categories_and_product_counts(
    admin: TestClient, catalogue: None
) -> None:
    kettles = admin_row(admin, "kitchen-kettles")
    admin.patch(
        f"{API}/admin/categories/{kettles['id']}",
        json={"is_hidden": True},
        headers=csrf_headers(admin),
    )

    row = admin_row(admin, "kitchen-kettles")

    assert (row["is_hidden"], row["product_count"], row["parent_slug"]) == (True, 1, "kitchen")


def test_only_admins_manage_categories(
    db_session: Session,
    as_user: Callable[[User], TestClient],
    catalogue: None,
) -> None:
    buyer = as_user(make_user(db_session))

    assert buyer.get(f"{API}/admin/categories").status_code == 403
