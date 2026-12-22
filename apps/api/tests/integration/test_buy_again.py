"""Buy again (Nepal roadmap N2): a past order's items go back into the cart at today's offer."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.escrow.models import Order, OrderStatus
from tests.factories.catalog import offer, product, seller
from tests.integration.test_orders import API, add, headers, place


@pytest.fixture
def offers(db_session: Session) -> dict[tuple[str, str], uuid.UUID]:
    """Kettle sold by SA and (dearer) SB; Shawl sold by SB only."""
    import_catalogue(
        db_session,
        [seller("SA"), seller("SB")],
        [
            product(
                "O1",
                name="Kettle",
                offers=[offer("SA", 200_000, fee=10_000, stock=5), offer("SB", 250_000, stock=5)],
            ),
            product("O2", name="Shawl", offers=[offer("SB", 500_000, fee=0, stock=2)]),
        ],
        demo_password="test-password-123",
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.price_paisa, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    seller_by_price = {200_000: "SA", 250_000: "SB", 500_000: "SB"}
    return {(ref, seller_by_price[price]): oid for ref, price, oid in rows}


def _past_order(client: TestClient, db: Session, items: list[tuple[uuid.UUID, int]]) -> str:
    for offer_id, qty in items:
        add(client, offer_id, qty)
    r = place(client)
    assert r.status_code == 201, r.text
    order_id = r.json()["orders"][0]["id"]
    db.execute(Order.__table__.update().values(status=OrderStatus.COMPLETED))
    db.commit()
    return str(order_id)


def _buy_again(client: TestClient, order_id: str) -> Any:
    return client.post(f"{API}/orders/{order_id}/buy-again", headers=headers(client))


def test_adds_items_back_at_todays_price(
    client: TestClient, db_session: Session, offers: dict[tuple[str, str], uuid.UUID]
) -> None:
    kettle = offers[("O1", "SA")]
    order_id = _past_order(client, db_session, [(kettle, 2)])
    db_session.get(Offer, kettle).price_paisa = 180_000  # type: ignore[union-attr]
    db_session.commit()

    r = _buy_again(client, order_id)

    assert r.status_code == 200, r.text
    body = r.json()
    assert [(a["name_en"], a["quantity"]) for a in body["added"]] == [("Kettle", 2)]
    assert body["unavailable"] == []
    line = body["cart"]["groups"][0]["items"][0]
    assert line["offer_id"] == str(kettle)
    assert line["unit_price_paisa"] == 180_000


def test_falls_back_to_another_seller_when_the_first_is_sold_out(
    client: TestClient, db_session: Session, offers: dict[tuple[str, str], uuid.UUID]
) -> None:
    order_id = _past_order(client, db_session, [(offers[("O1", "SA")], 1)])
    db_session.get(Offer, offers[("O1", "SA")]).stock = 0  # type: ignore[union-attr]
    db_session.commit()

    body = _buy_again(client, order_id).json()

    assert body["unavailable"] == []
    assert body["cart"]["groups"][0]["items"][0]["offer_id"] == str(offers[("O1", "SB")])


def test_lists_items_nobody_sells_any_more(
    client: TestClient, db_session: Session, offers: dict[tuple[str, str], uuid.UUID]
) -> None:
    order_id = _past_order(client, db_session, [(offers[("O2", "SB")], 1)])
    db_session.get(Offer, offers[("O2", "SB")]).stock = 0  # type: ignore[union-attr]
    db_session.commit()

    body = _buy_again(client, order_id).json()

    assert body["added"] == []
    assert [(u["name_en"], u["reason"]) for u in body["unavailable"]] == [("Shawl", "out_of_stock")]
    assert body["cart"]["item_count"] == 0


def test_caps_the_quantity_at_available_stock(
    client: TestClient, db_session: Session, offers: dict[tuple[str, str], uuid.UUID]
) -> None:
    order_id = _past_order(client, db_session, [(offers[("O2", "SB")], 2)])
    db_session.get(Offer, offers[("O2", "SB")]).stock = 1  # type: ignore[union-attr]
    db_session.commit()

    body = _buy_again(client, order_id).json()

    assert [a["quantity"] for a in body["added"]] == [1]


def test_refuses_orders_still_under_way(
    client: TestClient, offers: dict[tuple[str, str], uuid.UUID]
) -> None:
    add(client, offers[("O1", "SA")])
    order_id = place(client).json()["orders"][0]["id"]  # COD_PENDING

    r = _buy_again(client, order_id)

    assert r.status_code == 409
    assert r.json()["code"] == "order_not_finished"


def test_another_shoppers_order_is_not_found(
    client: TestClient, app: Any, db_session: Session, offers: dict[tuple[str, str], uuid.UUID]
) -> None:
    order_id = _past_order(client, db_session, [(offers[("O1", "SA")], 1)])
    client.cookies.clear()  # a different device, no session

    r = _buy_again(client, order_id)

    assert r.status_code == 404
