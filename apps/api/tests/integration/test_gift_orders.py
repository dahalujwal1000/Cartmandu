# ruff: noqa: F811 (fixtures shared from test_orders and test_reviews)
"""Gift orders (Nepal roadmap N4): a message for the recipient, and slips without prices."""

import re
import uuid
from collections.abc import Callable
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.escrow.models import Order, OrderStatus
from app.modules.users.models import User
from tests.integration.test_orders import ADDRESS, add, offers, place  # noqa: F401
from tests.integration.test_receipts import order_for
from tests.integration.test_reviews import as_user, named, shop  # noqa: F401

API = "/api/v1"
GIFT_BODY = {"address": ADDRESS, "gift": True}


def placed_orders(session: Session) -> list[Order]:
    return list(session.scalars(select(Order).order_by(Order.seq)))


def test_a_gift_message_is_stored_trimmed_on_every_order_of_the_checkout(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    add(client, offers["O2"])

    r = place(client, body={**GIFT_BODY, "gift_message": "  Happy Dashain, Aama!\n  "})

    assert r.status_code == 201, r.text
    orders = placed_orders(db_session)
    assert len(orders) == 2
    assert [(o.is_gift, o.gift_message) for o in orders] == [
        (True, "Happy Dashain, Aama!"),
        (True, "Happy Dashain, Aama!"),
    ]
    detail = client.get(f"{API}/orders/{orders[0].id}").json()
    assert (detail["is_gift"], detail["gift_message"]) == (True, "Happy Dashain, Aama!")


def test_a_message_without_the_gift_box_ticked_is_dropped(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])

    r = place(client, body={"address": ADDRESS, "gift_message": "hello"})

    assert r.status_code == 201, r.text
    [order] = placed_orders(db_session)
    assert (order.is_gift, order.gift_message) == (False, None)


def test_a_message_over_200_characters_is_refused(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])

    r = place(client, body={**GIFT_BODY, "gift_message": "x" * 201}, expected=0)

    assert r.status_code == 422
    assert placed_orders(db_session) == []


def test_markup_is_kept_as_plain_text(
    client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    message = "<b>Love</b> & <script>alert(1)</script>"

    assert place(client, body={**GIFT_BODY, "gift_message": message}).status_code == 201

    [order] = placed_orders(db_session)
    assert order.gift_message == message  # stored as typed; every page renders it as text
    receipt = client.get(f"{API}/orders/{order.id}/receipt")
    assert receipt.headers["content-type"].startswith("application/json")
    assert receipt.json()["gift_message"] == message


def make_gift(session: Session, order: Order, message: str | None = "Happy Tihar") -> None:
    order.is_gift = True
    order.gift_message = message
    session.commit()


def money(body: Any) -> list[str]:
    """Every field name that carries an amount."""
    found: list[str] = []

    def walk(value: Any, path: str) -> None:
        if isinstance(value, dict):
            for k, v in value.items():
                walk(v, f"{path}.{k}")
        elif isinstance(value, list):
            for v in value:
                walk(v, path)
        elif re.search(r"paisa", path) and value:
            found.append(path)

    walk(body, "")
    return found


def test_the_gift_slip_has_the_message_and_no_amounts(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    buyer = named(db_session, "Maya Gurung")
    order = order_for(db_session, shop, buyer, status=OrderStatus.SHIPPED)
    make_gift(db_session, order)

    r = as_user(buyer).get(f"{API}/orders/{order.id}/gift-slip")

    assert r.status_code == 200, r.text
    body = r.json()
    assert body["gift_message"] == "Happy Tihar"
    assert body["number"] == order.number
    assert [(i["name_en"], i["quantity"]) for i in body["items"]] == [("kettle", 1)]
    assert money(body) == []


def test_only_gift_orders_have_a_gift_slip(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    buyer = named(db_session, "Maya Gurung")
    order = order_for(db_session, shop, buyer, status=OrderStatus.SHIPPED)

    r = as_user(buyer).get(f"{API}/orders/{order.id}/gift-slip")

    assert r.status_code == 404
    assert r.json()["code"] == "not_a_gift"


def test_the_packing_slip_shows_the_message(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    buyer = named(db_session, "Maya Gurung")
    order = order_for(db_session, shop, buyer, status=OrderStatus.PAID_HELD)
    make_gift(db_session, order)

    body = as_user(shop["SA"]).get(f"{API}/seller/orders/{order.id}/slip").json()

    assert (body["is_gift"], body["gift_message"]) == (True, "Happy Tihar")
    assert body["cod_to_collect_paisa"] == 0  # prepaid: no amount anywhere on the slip
