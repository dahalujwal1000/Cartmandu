# ruff: noqa: F811 (the offers fixture is shared from test_orders)
"""A guest finds an order by its number and phone, on any device (R81, ADR 0046)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.factories.users import login, make_user
from tests.integration.test_orders import ADDRESS, add, headers, offers, place  # noqa: F401

API = "/api/v1"
PHONE = ADDRESS["phone"]


@pytest.fixture
def placed(client: TestClient, offers: Any) -> dict[str, Any]:
    """An order placed as a guest on the first device."""
    add(client, offers["O1"], 2)
    r = place(client)
    assert r.status_code == 201, r.text
    orders = client.get(f"{API}/orders").json()["items"]
    detail: dict[str, Any] = client.get(f"{API}/orders/{orders[0]['id']}").json()
    return detail


def look(client: TestClient, number: str, phone: str = PHONE) -> Any:
    client.cookies.clear()  # another device
    return client.post(
        f"{API}/orders/lookup", json={"number": number, "phone": phone}, headers=headers(client)
    )


def test_shows_where_the_order_is(client: TestClient, placed: dict[str, Any]) -> None:
    r = look(client, placed["number"])

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["number"], body["status"]) == (placed["number"], placed["status"])
    assert body["seller_name"] == placed["seller_name"]
    assert (body["earliest_date"], body["latest_date"]) == (
        placed["earliest_date"],
        placed["latest_date"],
    )
    assert [(i["name_en"], i["quantity"]) for i in body["items"]] == [
        (i["name_en"], i["quantity"]) for i in placed["items"]
    ]
    assert [e["status"] for e in body["events"]] == [e["status"] for e in placed["events"]]


def test_tells_nothing_private(client: TestClient, placed: dict[str, Any]) -> None:
    """Riders and shops know number and phone, so this must not hold the code or the address."""
    text = look(client, placed["number"]).text

    for private in ("paisa", "address", "Ram Demo", "Baneshwor", PHONE, "code_expires", "reason"):
        assert private not in text, private
    assert placed["id"] not in text


@pytest.mark.parametrize("phone", ["+977 980-0000002", "९८०००००००२", " 98000 00002 "])
def test_understands_how_people_write_a_phone_number(
    client: TestClient, placed: dict[str, Any], phone: str
) -> None:
    assert look(client, placed["number"], phone).status_code == 200


def test_understands_how_people_write_an_order_number(
    client: TestClient, placed: dict[str, Any]
) -> None:
    _, checkout, seq = placed["number"].split("-")

    for typed in (f"cm-{checkout}-{seq}", f" CM {checkout} {seq} ", f"{int(checkout)}-{seq}"):
        assert look(client, typed).status_code == 200, typed


def test_a_wrong_number_and_a_wrong_phone_get_one_answer(
    client: TestClient, placed: dict[str, Any]
) -> None:
    answers = [
        look(client, placed["number"], "9811111111"),
        look(client, "CM-999999-1"),
        look(client, "my order"),
    ]

    assert [a.status_code for a in answers] == [404, 404, 404]
    assert len({a.json()["code"] for a in answers}) == 1


def test_an_order_from_an_account_needs_the_account(
    client: TestClient, offers: Any, db_session: Session
) -> None:
    login(client, make_user(db_session, email="lookup@example.com"))
    add(client, offers["O1"])
    assert place(client).status_code == 201
    number = client.get(f"{API}/orders").json()["items"][0]["number"]

    assert look(client, number).status_code == 404


class TestGuessing:
    def test_a_phone_number_cannot_be_tried_against_many_orders(
        self, client: TestClient, placed: dict[str, Any]
    ) -> None:
        for n in range(5):
            assert look(client, f"CM-90000{n}-1").status_code == 404

        r = look(client, placed["number"])

        assert r.status_code == 429
        assert int(r.headers["retry-after"]) > 0

    def test_an_order_cannot_be_tried_with_many_phone_numbers(
        self, client: TestClient, placed: dict[str, Any]
    ) -> None:
        for n in range(5):
            assert look(client, placed["number"], f"981111111{n}").status_code == 404

        assert look(client, placed["number"]).status_code == 429

    def test_half_a_number_is_a_slip_and_not_a_guess(
        self, client: TestClient, placed: dict[str, Any]
    ) -> None:
        """The number of the whole checkout, as it stood on the thank-you page, found nothing and
        closed the phone number after five tries."""
        whole = placed["number"].rsplit("-", 1)[0]
        for _ in range(6):
            assert look(client, whole).status_code == 404

        assert look(client, placed["number"]).status_code == 200

    def test_looking_again_and_again_at_ones_own_order_is_fine(
        self, client: TestClient, placed: dict[str, Any]
    ) -> None:
        assert {look(client, placed["number"]).status_code for _ in range(8)} == {200}
