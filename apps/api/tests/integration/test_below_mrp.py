"""Products well below the price printed on them (MRP), the biggest gap first."""

from dataclasses import replace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from tests.factories.catalog import offer, product, seller

API = "/api/v1/products"


@pytest.fixture
def shop(db_session: Session) -> Session:
    def printed(ref: str, mrp: int | None, price: int, **more: Any) -> Any:
        return replace(product(ref, name=ref, offers=[offer("S1", price, **more)]), mrp_paisa=mrp)

    records = [
        printed("Ten off", 100_000, 90_000),
        printed("Nine off", 100_000, 91_000),
        printed("Half", 40_000, 20_000),
        printed("No printed price", None, 10_000),
        printed("Sold out", 100_000, 10_000, stock=0),
        printed("Dear delivery", 100_000, 80_000, fee=15_000),
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")
    db_session.commit()
    return db_session


def names(client: TestClient, **params: Any) -> list[str]:
    r = client.get(API, params=params)
    assert r.status_code == 200, r.text
    return [item["name_en"] for item in r.json()["items"]]


def test_the_biggest_gap_comes_first_and_only_what_can_be_bought(
    client: TestClient, shop: Session
) -> None:
    assert names(client, min_discount=10, sort="discount") == ["Half", "Ten off"]


def test_without_the_filter_the_rest_follows(client: TestClient, shop: Session) -> None:
    everything = names(client, sort="discount")
    assert everything[-1] == "No printed price"
    assert len(everything) == 6


def test_the_filter_goes_with_any_order(client: TestClient, shop: Session) -> None:
    assert names(client, min_discount=10, sort="price_desc") == ["Ten off", "Half"]


@pytest.mark.parametrize("percent", [0, 100])
def test_the_percentage_is_checked(client: TestClient, shop: Session, percent: int) -> None:
    assert client.get(API, params={"min_discount": percent}).status_code == 422
