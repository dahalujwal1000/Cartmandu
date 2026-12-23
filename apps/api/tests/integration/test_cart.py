"""Cart for guests and buyers: live pricing, stock limits, merging on sign-in, access rules."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.auth.cookies import CART_COOKIE
from app.modules.cart import service as cart_service
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.users.service import UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"


@pytest.fixture
def offers(db_session: Session) -> dict[str, uuid.UUID]:
    """Offer ids by name: two sellers; A1/A2 from S1 (fees 100 and 300), B1 from S2."""
    import_catalogue(
        db_session,
        [seller("S1"), seller("S2", ships_from="Kaski")],
        [
            product("C1", name="Alpha Shoes", offers=[offer("S1", 1000, fee=100, stock=3)]),
            product("C2", name="Bravo Bag", offers=[offer("S1", 2500, fee=300, stock=20)]),
            product("C3", name="Charlie Tea", offers=[offer("S2", 400, fee=50, stock=5)]),
            product("C4", name="Delta Gone", offers=[offer("S2", 900, stock=0)]),
        ],
        demo_password="test-password-123",
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    by_ref = {ref: offer_id for ref, offer_id in rows}
    return {"A1": by_ref["C1"], "A2": by_ref["C2"], "B1": by_ref["C3"], "OUT": by_ref["C4"]}


def add(client: TestClient, offer_id: uuid.UUID, quantity: int = 1, **headers: str) -> Any:
    return client.post(
        f"{API}/cart/items",
        json={"offer_id": str(offer_id), "quantity": quantity},
        headers=headers,
    )


def lines(body: dict[str, Any]) -> dict[str, int]:
    return {i["name_en"]: i["quantity"] for g in body["groups"] for i in g["items"]}


class TestGuestCart:
    def test_empty_cart(self, client: TestClient) -> None:
        body = client.get(f"{API}/cart").json()

        assert body == {
            "groups": [],
            "item_count": 0,
            "subtotal_paisa": 0,
            "delivery_fee_paisa": 0,
            "total_paisa": 0,
            "can_checkout": False,
            "saved": [],  # saved for later (N11)
        }
        assert CART_COOKIE not in client.cookies  # no cart is created just by looking

    def test_first_add_issues_a_strict_httponly_cookie(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        response = add(client, offers["A1"])

        assert response.status_code == 201
        cookie = response.headers["set-cookie"].lower()
        assert f"{CART_COOKIE}=" in cookie
        assert "httponly" in cookie
        assert "samesite=strict" in cookie
        assert "path=/api/v1" in cookie

    def test_cart_groups_by_seller_with_one_delivery_fee_each(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["A1"], 2)
        add(client, offers["A2"])
        body = add(client, offers["B1"]).json()

        s1, s2 = body["groups"]
        assert [i["name_en"] for i in s1["items"]] == ["Alpha Shoes", "Bravo Bag"]
        assert s1["subtotal_paisa"] == 2 * 1000 + 2500
        assert s1["delivery_fee_paisa"] == 300  # highest fee of the seller's items
        assert s2["ships_from_district"] == "Kaski"
        assert body["item_count"] == 4
        assert body["subtotal_paisa"] == 4500 + 400
        assert body["total_paisa"] == 4900 + 300 + 50
        assert body["can_checkout"] is True

    def test_adding_the_same_offer_again_raises_the_quantity(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["A1"])
        body = add(client, offers["A1"], 2).json()

        assert lines(body) == {"Alpha Shoes": 3}

    def test_cannot_add_more_than_in_stock(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["A1"], 2)
        response = add(client, offers["A1"], 2)

        assert response.status_code == 409
        assert response.json()["code"] == "insufficient_stock"
        assert response.json()["detail"] == "Only 3 left in stock."

    def test_out_of_stock_offer(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        response = add(client, offers["OUT"])

        assert response.status_code == 409
        assert response.json()["detail"] == "This item is out of stock."

    def test_per_item_limit(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        add(client, offers["A2"], 8)

        assert add(client, offers["A2"], 3).json()["code"] == "quantity_limit"
        assert add(client, offers["A2"], 11).status_code == 422  # rejected by the schema

    def test_unknown_offer(self, client: TestClient) -> None:
        response = add(client, uuid.uuid4())

        assert response.status_code == 409
        assert response.json()["code"] == "offer_unavailable"

    def test_line_limit(
        self,
        client: TestClient,
        offers: dict[str, uuid.UUID],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        monkeypatch.setattr(cart_service, "MAX_LINES", 1)
        add(client, offers["A1"])

        assert add(client, offers["A2"]).json()["code"] == "cart_full"

    def test_update_and_remove(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        add(client, offers["A1"])
        item_id = add(client, offers["A2"]).json()["groups"][0]["items"][1]["id"]

        updated = client.patch(f"{API}/cart/items/{item_id}", json={"quantity": 4})
        assert lines(updated.json()) == {"Alpha Shoes": 1, "Bravo Bag": 4}

        removed = client.delete(f"{API}/cart/items/{item_id}")
        assert lines(removed.json()) == {"Alpha Shoes": 1}

        again = client.delete(f"{API}/cart/items/{item_id}")
        assert again.status_code == 404
        assert again.json()["code"] == "cart_item_not_found"

    def test_update_checks_stock(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        item_id = add(client, offers["A1"]).json()["groups"][0]["items"][0]["id"]

        response = client.patch(f"{API}/cart/items/{item_id}", json={"quantity": 4})

        assert response.json()["code"] == "insufficient_stock"

    def test_one_guest_cannot_touch_another_guests_items(
        self, client: TestClient, app: Any, offers: dict[str, uuid.UUID]
    ) -> None:
        item_id = add(client, offers["A1"]).json()["groups"][0]["items"][0]["id"]

        with TestClient(app) as other:
            assert other.delete(f"{API}/cart/items/{item_id}").status_code == 404
            assert other.get(f"{API}/cart").json()["item_count"] == 0

    def test_made_up_cart_token_is_replaced_by_a_server_token(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        client.cookies.set(CART_COOKIE, "chosen-by-the-client", path="/api/v1")
        assert client.get(f"{API}/cart").json()["item_count"] == 0

        response = add(client, offers["A1"])

        assert "chosen-by-the-client" not in response.headers["set-cookie"]

    def test_only_json_bodies_are_accepted(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        # A cross-site HTML form can only send form or text bodies, which are refused.
        response = client.post(
            f"{API}/cart/items",
            content=f'{{"offer_id": "{offers["A1"]}"}}',
            headers={"content-type": "text/plain"},
        )

        assert response.status_code == 422


class TestLivePricing:
    def test_price_and_stock_changes_show_up_in_the_cart(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["A1"], 3)
        add(client, offers["B1"])
        a1 = db_session.get(Offer, offers["A1"])
        b1 = db_session.get(Offer, offers["B1"])
        assert a1 is not None and b1 is not None
        a1.price_paisa, a1.stock = 900, 2
        b1.is_active = False
        db_session.commit()

        body = client.get(f"{API}/cart").json()
        items = {i["name_en"]: i for g in body["groups"] for i in g["items"]}

        assert items["Alpha Shoes"]["unit_price_paisa"] == 900
        assert items["Alpha Shoes"]["issue"] == "exceeds_stock"
        assert items["Alpha Shoes"]["max_quantity"] == 2
        assert items["Charlie Tea"]["issue"] == "unavailable"
        assert items["Charlie Tea"]["line_total_paisa"] == 0
        assert body["groups"][1]["delivery_fee_paisa"] == 0  # nothing left to ship from S2
        assert body["can_checkout"] is False

    def test_lines_added_together_keep_their_places_when_one_changes(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        # "Buy again" and signing in add several lines at once.
        add(client, offers["A1"])
        body = add(client, offers["B1"]).json()
        before = [i["id"] for g in body["groups"] for i in g["items"]]

        changed = client.patch(f"{API}/cart/items/{before[0]}", json={"quantity": 2})

        assert changed.status_code == 200, changed.text
        for cart in (changed.json(), client.get(f"{API}/cart").json()):
            assert [i["id"] for g in cart["groups"] for i in g["items"]] == before


class TestBuyerCart:
    def test_cart_is_kept_across_sign_ins(
        self, client: TestClient, app: Any, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        buyer = make_user(db_session)
        login(client, buyer)
        add(client, offers["A1"], **csrf_headers(client))

        with TestClient(app) as phone:
            login(phone, buyer)
            assert lines(phone.get(f"{API}/cart").json()) == {"Alpha Shoes": 1}

    def test_guest_cart_merges_into_the_buyers_cart_on_sign_in(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        buyer = make_user(db_session)
        login(client, buyer)
        add(client, offers["A1"], 1, **csrf_headers(client))
        client.post(f"{API}/auth/logout", headers=csrf_headers(client))

        add(client, offers["A1"], 2)  # as a guest: 1 + 2 = 3, the stock
        add(client, offers["B1"])
        login(client, buyer)
        response = client.get(f"{API}/cart")

        assert lines(response.json()) == {"Alpha Shoes": 3, "Charlie Tea": 1}
        assert f'{CART_COOKIE}=""' in response.headers["set-cookie"]  # guest cookie cleared

    def test_merge_caps_quantities_at_stock(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        buyer = make_user(db_session)
        login(client, buyer)
        add(client, offers["A1"], 2, **csrf_headers(client))
        client.post(f"{API}/auth/logout", headers=csrf_headers(client))
        add(client, offers["A1"], 3)

        login(client, buyer)

        assert lines(client.get(f"{API}/cart").json()) == {"Alpha Shoes": 3}

    def test_signed_in_changes_need_the_csrf_header(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        login(client, make_user(db_session))

        response = add(client, offers["A1"])

        assert response.status_code == 403
        assert response.json()["code"] == "csrf_failed"

    @pytest.mark.parametrize("role", [UserRole.SELLER, UserRole.RIDER, UserRole.ADMIN])
    def test_only_buyers_can_shop(
        self, client: TestClient, db_session: Session, role: UserRole
    ) -> None:
        login(client, make_user(db_session, role))

        response = client.get(f"{API}/cart")

        assert response.status_code == 403
        assert response.json()["code"] == "buyers_only"

    def test_expired_session_is_not_treated_as_a_guest(self, client: TestClient) -> None:
        # The client must refresh and retry, not silently fall back to an empty guest cart.
        client.cookies.set("tcn_access", "not-a-valid-token")

        assert client.get(f"{API}/cart").status_code == 401

    def test_rate_limited(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        statuses = {add(client, offers["A2"], 1).status_code for _ in range(61)}

        assert 429 in statuses
