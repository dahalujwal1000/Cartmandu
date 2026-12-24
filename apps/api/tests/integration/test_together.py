"""What goes with a product, to add in one go (R79, ADR 0045)."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue, refresh_details
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.escrow.service import Order, OrderStatus
from app.modules.users.models import User
from tests.factories.catalog import offer, product, seller
from tests.factories.users import login, make_user
from tests.integration.test_orders import add, place

API = "/api/v1"
KITCHEN = {"category": "Home & Lifestyle", "subcategory": "Kitchen"}


def slug(ref: str) -> str:
    return f"product-{ref.lower()}"


@pytest.fixture
def shop(db_session: Session) -> dict[tuple[str, str], uuid.UUID]:
    """A kettle that goes with tea, a cup and a shirt; (product, seller) -> offer."""
    import_catalogue(
        db_session,
        [seller("SA"), seller("SB")],
        [
            product(
                "KETTLE",
                offers=[offer("SA", 200_000, fee=10_000)],
                goes_with=(slug("TEA"), slug("CUP"), slug("SHIRT"), slug("SPOON")),
                **KITCHEN,
            ),
            product(
                "TEA",
                offers=[offer("SA", 52_000, fee=10_000), offer("SB", 50_000, fee=5_000)],
                **KITCHEN,
            ),
            product("CUP", offers=[offer("SB", 30_000, fee=5_000)], **KITCHEN),
            product("SHIRT", offers=[offer("SA", 90_000)], sizes=("M", "L")),
            product("SPOON", offers=[offer("SB", 9_000)], **KITCHEN),
            product("LAMP", offers=[offer("SA", 70_000)], **KITCHEN),
        ],
        demo_password="test-password-123",
    )
    rows = db_session.execute(
        select(Product.external_ref, User.email, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
        .join(User, User.id == Offer.seller_id)
    ).all()
    return {(ref, email.split("-")[0].upper()): offer_id for ref, email, offer_id in rows}


def together(client: TestClient, ref: str, offer_id: uuid.UUID | None = None) -> list[Any]:
    params = {"offer": str(offer_id)} if offer_id else {}
    r = client.get(f"{API}/products/{slug(ref)}/together", params=params)
    assert r.status_code == 200, r.text
    items: list[Any] = r.json()["items"]
    return items


def names(items: list[Any]) -> list[str]:
    return [i["product"]["slug"] for i in items]


def sell_out(session: Session, offer_id: uuid.UUID) -> None:
    session.execute(update(Offer).where(Offer.id == offer_id).values(stock=0))
    session.commit()


def test_shows_two_things_that_go_with_it(client: TestClient, shop: Any) -> None:
    items = together(client, "KETTLE")

    assert names(items) == [slug("TEA"), slug("CUP")]
    assert {i["reason"] for i in items} == {"goes_with"}


def test_something_sold_out_makes_way_for_the_next(
    client: TestClient, shop: Any, db_session: Session
) -> None:
    sell_out(db_session, shop["CUP", "SB"])

    assert names(together(client, "KETTLE")) == [slug("TEA"), slug("SPOON")]


def test_leaves_out_what_needs_a_size(client: TestClient, shop: Any, db_session: Session) -> None:
    for one in (("TEA", "SA"), ("TEA", "SB"), ("CUP", "SB")):
        sell_out(db_session, shop[one])

    assert names(together(client, "KETTLE")) == [slug("SPOON")]


def test_says_nothing_about_a_product_without_companions(client: TestClient, shop: Any) -> None:
    assert together(client, "LAMP") == []


def test_takes_the_offer_that_costs_less_in_one_parcel(client: TestClient, shop: Any) -> None:
    """Alone SB's tea is cheaper with delivery. With SA's kettle it needs no second parcel."""
    with_kettle = together(client, "KETTLE", shop["KETTLE", "SA"])[0]
    alone = together(client, "KETTLE")[0]

    assert with_kettle["offer_id"] == str(shop["TEA", "SA"])
    assert (with_kettle["price_paisa"], with_kettle["delivery_fee_paisa"]) == (52_000, 10_000)
    assert alone["offer_id"] == str(shop["TEA", "SB"])


def test_an_unknown_product_is_not_found(client: TestClient, shop: Any) -> None:
    assert client.get(f"{API}/products/no-such-thing/together").status_code == 404


def test_the_catalogue_files_bring_it_to_a_running_shop(
    client: TestClient, shop: Any, db_session: Session
) -> None:
    lamp = product("LAMP", offers=[], goes_with=(slug("CUP"),), **KITCHEN)

    refresh_details(db_session, [lamp])
    db_session.commit()

    assert names(together(client, "LAMP")) == [slug("CUP")]


class TestBoughtTogether:
    """What people really put in one order comes first, once three of them did."""

    def order(self, client: TestClient, session: Session, who: int, *offers: uuid.UUID) -> None:
        email = f"together{who}@example.com"
        user = session.scalar(select(User).where(User.email == email))
        login(client, user or make_user(session, email=email))
        for one in offers:
            add(client, one)
        assert place(client).status_code == 201

    def test_three_buyers_make_a_pair(
        self, client: TestClient, shop: Any, db_session: Session
    ) -> None:
        for who in range(3):
            self.order(client, db_session, who, shop["KETTLE", "SA"], shop["LAMP", "SA"])

        items = together(client, "KETTLE")

        assert names(items) == [slug("LAMP"), slug("TEA")]
        assert [i["reason"] for i in items] == ["bought_together", "goes_with"]
        assert names(together(client, "LAMP")) == [slug("KETTLE")]

    def test_one_buyer_who_comes_back_does_not(
        self, client: TestClient, shop: Any, db_session: Session
    ) -> None:
        for _ in range(3):
            self.order(client, db_session, 1, shop["KETTLE", "SA"], shop["LAMP", "SA"])

        assert names(together(client, "LAMP")) == []

    def test_cancelled_orders_do_not_count(
        self, client: TestClient, shop: Any, db_session: Session
    ) -> None:
        for who in range(3):
            self.order(client, db_session, who, shop["KETTLE", "SA"], shop["LAMP", "SA"])
        last = db_session.scalars(select(Order).order_by(Order.created_at.desc())).first()
        assert last is not None
        last.status = OrderStatus.CANCELLED
        db_session.commit()

        assert names(together(client, "LAMP")) == []
