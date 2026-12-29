"""What a guest ordered stays with the device they ordered on, also when somebody signs in there and
out again (QA report of 2.4.0, point 2). The account never gets to see it."""

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.auth.cookies import CART_COOKIE
from tests.factories.users import csrf_headers, login, make_user
from tests.integration.test_app_session import IN_APP, app_login, bearer
from tests.integration.test_cart import lines
from tests.integration.test_orders import ADDRESS, add, offers, place

__all__ = ["offers"]  # the fixture of the order tests

API = "/api/v1"


def orders(client: TestClient) -> list[dict[str, Any]]:
    response = client.get(f"{API}/orders")
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return items


def order_as_guest(client: TestClient, offer: uuid.UUID) -> dict[str, Any]:
    add(client, offer)
    assert place(client).status_code == 201
    return orders(client)[0]


def sign_out(client: TestClient) -> None:
    assert client.post(f"{API}/auth/logout", headers=csrf_headers(client)).status_code == 204


class TestOnTheWebsite:
    def test_the_order_is_there_again_after_signing_out(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        order = order_as_guest(client, offers["O1"])
        login(client, make_user(db_session))
        client.get(f"{API}/cart")
        sign_out(client)

        assert [o["number"] for o in orders(client)] == [order["number"]]
        detail = client.get(f"{API}/orders/{order['id']}")
        assert detail.json()["address"]["tole"] == ADDRESS["tole"]

    def test_it_stays_when_the_guest_goes_on_shopping(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        order = order_as_guest(client, offers["O1"])
        login(client, make_user(db_session))
        client.get(f"{API}/cart")
        sign_out(client)

        add(client, offers["O2"])

        assert [o["number"] for o in orders(client)] == [order["number"]]

    def test_an_account_on_that_device_does_not_see_it(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        order = order_as_guest(client, offers["O1"])
        login(client, make_user(db_session))

        assert orders(client) == []
        assert client.get(f"{API}/orders/{order['id']}").status_code == 404
        code = client.post(
            f"{API}/orders/{order['id']}/delivery-code", headers=csrf_headers(client)
        )
        assert code.status_code == 404
        cancelled = client.post(
            f"{API}/orders/{order['id']}/cancel",
            headers={**csrf_headers(client), "Idempotency-Key": str(uuid.uuid4())},
        )
        assert cancelled.status_code == 404

    def test_the_cart_moves_to_the_account_once_and_leaves_the_device(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        order_as_guest(client, offers["O1"])
        add(client, offers["O1"])
        login(client, make_user(db_session))

        client.get(f"{API}/cart")
        again = client.get(f"{API}/cart")

        assert lines(again.json()) == {"Kettle": 1}
        sign_out(client)
        assert lines(client.get(f"{API}/cart").json()) == {}

    def test_without_an_order_nothing_of_the_guest_stays(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        login(client, make_user(db_session))

        client.get(f"{API}/cart")

        assert CART_COOKIE not in client.cookies


class TestInTheApp:
    def test_the_key_is_only_taken_away_when_it_opens_no_order(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        added = client.post(
            f"{API}/cart/items", json={"offer_id": str(offers["O1"]), "quantity": 1}, headers=IN_APP
        )
        key = {"X-Cart-Token": added.headers["X-Cart-Token"]}
        total = client.post(
            f"{API}/checkout/quote", json={"address": ADDRESS}, headers={**IN_APP, **key}
        ).json()["total_paisa"]
        placed = client.post(
            f"{API}/checkout",
            json={"address": ADDRESS, "payment_method": "cod", "expected_total_paisa": total},
            headers={**IN_APP, **key, "Idempotency-Key": str(uuid.uuid4())},
        )
        assert placed.status_code == 201, placed.text
        signed_in = bearer(app_login(client, make_user(db_session).email)["access"])

        cart = client.get(f"{API}/cart", headers={**signed_in, **key})

        assert "X-Cart-Token" not in cart.headers
        assert client.get(f"{API}/orders", headers={**signed_in, **key}).json()["items"] == []
        mine = client.get(f"{API}/orders", headers={**IN_APP, **key}).json()["items"]
        assert [o["number"] for o in mine] == [placed.json()["orders"][0]["number"]]
