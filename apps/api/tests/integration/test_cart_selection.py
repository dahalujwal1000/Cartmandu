# ruff: noqa: F811 (the offers fixture is shared from test_orders)
"""Choose cart items, and save for later (Nepal roadmap N11)."""

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.factories.users import login, make_user
from tests.integration.test_orders import ADDRESS, add, headers, offers, place  # noqa: F401

API = "/api/v1"


def cart(client: TestClient) -> dict[str, Any]:
    r = client.get(f"{API}/cart")
    assert r.status_code == 200, r.text
    return dict(r.json())


def line(client: TestClient, offer_id: uuid.UUID) -> dict[str, Any]:
    return next(
        i for g in cart(client)["groups"] for i in g["items"] if i["offer_id"] == str(offer_id)
    )


def tick(client: TestClient, item_id: str, selected: bool) -> Any:
    return client.patch(
        f"{API}/cart/items/{item_id}", json={"selected": selected}, headers=headers(client)
    )


def test_lines_are_ticked_by_default_and_totals_count_ticked_lines_only(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])  # Rs. 2,000 + Rs. 100 delivery
    add(client, offers["O2"])  # Rs. 5,000, free delivery
    assert line(client, offers["O1"])["selected"] is True

    r = tick(client, line(client, offers["O2"])["id"], False)

    assert r.status_code == 200, r.text
    body = cart(client)
    assert (body["subtotal_paisa"], body["delivery_fee_paisa"], body["total_paisa"]) == (
        200_000,
        10_000,
        210_000,
    )
    assert body["can_checkout"] is True
    quote = client.post(f"{API}/checkout/quote", json={"address": ADDRESS}).json()
    assert [i["offer_id"] for s in quote["shipments"] for i in s["items"]] == [str(offers["O1"])]


def test_checkout_places_ticked_lines_and_leaves_the_rest_in_the_cart(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    add(client, offers["O2"])
    tick(client, line(client, offers["O2"])["id"], False)

    r = place(client)

    assert r.status_code == 201, r.text
    assert len(r.json()["orders"]) == 1
    left = cart(client)
    assert [i["offer_id"] for g in left["groups"] for i in g["items"]] == [str(offers["O2"])]
    assert left["groups"][0]["items"][0]["selected"] is False


def test_with_no_ticked_lines_checkout_is_not_ready(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    tick(client, line(client, offers["O1"])["id"], False)

    assert cart(client)["can_checkout"] is False
    r = client.post(f"{API}/checkout/quote", json={"address": ADDRESS})
    assert r.status_code == 409
    assert r.json()["code"] == "cart_not_ready"


def test_a_line_saved_for_later_comes_back_with_its_quantity(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"], quantity=3)
    item_id = line(client, offers["O1"])["id"]

    saved = client.post(f"{API}/cart/items/{item_id}/save", headers=headers(client))

    assert saved.status_code == 200, saved.text
    assert saved.json()["groups"] == []
    [kept] = saved.json()["saved"]
    assert (kept["offer_id"], kept["quantity"], kept["name_en"]) == (
        str(offers["O1"]),
        3,
        "Kettle",
    )

    back = client.post(f"{API}/cart/saved/{kept['id']}/move-to-cart", headers=headers(client))

    assert back.status_code == 200, back.text
    assert back.json()["saved"] == []
    assert line(client, offers["O1"])["quantity"] == 3
    assert line(client, offers["O1"])["selected"] is True


def test_a_saved_line_can_be_removed(client: TestClient, offers: dict[str, uuid.UUID]) -> None:
    add(client, offers["O1"])
    item_id = line(client, offers["O1"])["id"]
    kept = client.post(f"{API}/cart/items/{item_id}/save", headers=headers(client)).json()

    r = client.delete(f"{API}/cart/saved/{kept['saved'][0]['id']}", headers=headers(client))

    assert r.status_code == 200, r.text
    assert r.json()["saved"] == []
    missing = client.delete(f"{API}/cart/saved/{uuid.uuid4()}", headers=headers(client))
    assert missing.status_code == 404
    assert missing.json()["code"] == "saved_item_not_found"


def test_saved_lines_survive_signing_in(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"], quantity=2)  # as a guest
    item_id = line(client, offers["O1"])["id"]
    client.post(f"{API}/cart/items/{item_id}/save", headers=headers(client))

    login(client, make_user(db_session))

    body = cart(client)
    assert body["groups"] == []
    assert [(s["offer_id"], s["quantity"]) for s in body["saved"]] == [(str(offers["O1"]), 2)]


def buy_now(client: TestClient, offer_id: uuid.UUID, quantity: int = 1) -> Any:
    return client.post(
        f"{API}/cart/items",
        json={"offer_id": str(offer_id), "quantity": quantity, "buy_now": True},
        headers=headers(client),
    )


def test_buy_now_takes_only_that_item_to_checkout_and_keeps_the_rest(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"], 2)

    r = buy_now(client, offers["O2"])

    assert r.status_code == 201, r.text
    assert r.json()["can_checkout"] is True
    assert line(client, offers["O2"])["selected"] is True
    kept = line(client, offers["O1"])
    assert (kept["selected"], kept["quantity"]) == (False, 2)
    quote = client.post(f"{API}/checkout/quote", json={"address": ADDRESS}).json()
    assert [i["offer_id"] for s in quote["shipments"] for i in s["items"]] == [str(offers["O2"])]


def test_buy_now_buys_the_chosen_quantity_however_often_it_is_pressed(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"], 3)

    buy_now(client, offers["O1"], 2)
    buy_now(client, offers["O1"], 2)

    assert line(client, offers["O1"])["quantity"] == 2


def test_a_refused_buy_now_leaves_the_cart_as_it_was(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])

    r = buy_now(client, offers["O2"], 2)  # only one in stock

    assert r.status_code == 409
    assert r.json()["code"] == "insufficient_stock"
    body = cart(client)
    assert [(i["offer_id"], i["selected"]) for g in body["groups"] for i in g["items"]] == [
        (str(offers["O1"]), True)
    ]


def test_adding_an_unticked_item_again_ticks_it(
    client: TestClient, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    tick(client, line(client, offers["O1"])["id"], False)

    add(client, offers["O1"])

    again = line(client, offers["O1"])
    assert (again["selected"], again["quantity"]) == (True, 2)


def test_a_patch_must_change_something(client: TestClient, offers: dict[str, uuid.UUID]) -> None:
    add(client, offers["O1"])

    r = client.patch(
        f"{API}/cart/items/{line(client, offers['O1'])['id']}", json={}, headers=headers(client)
    )

    assert r.status_code == 422
