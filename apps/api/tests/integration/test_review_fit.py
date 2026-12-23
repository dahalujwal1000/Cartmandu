"""Buyers say how a size fits, and the product page sums it up beside the sizes."""

import dataclasses
import uuid
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.reviews.models import Review, ReviewStatus
from app.modules.users.models import User
from app.modules.users.service import find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, make_user
from tests.integration.test_reviews import buy

API = "/api/v1"
SHOES, KETTLE = "product-sh1", "product-k1"
GOOD = {"rating": 4, "title": None, "body": "Comfortable from the first day."}
AsUser = Callable[..., TestClient]


@pytest.fixture
def shop(db_session: Session) -> dict[str, Any]:
    sa = seller("SA")
    shoes = product("SH1", name="Shoes", offers=[offer("SA", 200_000, stock=8)])
    import_catalogue(
        db_session,
        [sa],
        [
            dataclasses.replace(shoes, sizes=("EU 41", "EU 42")),
            product("K1", name="Kettle", offers=[offer("SA", 200_000, stock=8)]),
        ],
        demo_password=DEFAULT_PASSWORD,
    )
    rows = db_session.execute(
        select(Product.external_ref, ProductVariant.attributes, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    found: dict[str, Any] = {
        "shoes 42" if ref == "SH1" else "kettle": offer_id
        for ref, attributes, offer_id in rows
        if ref == "K1" or attributes["size"] == "EU 42"
    }
    return {**found, "SA": find_by_email(db_session, sa.email)}


def received(session: Session, shop: dict[str, Any], item: str = "shoes 42") -> User:
    buyer = make_user(session)
    size = {"size": "EU 42"} if item == "shoes 42" else {}
    buy(session, shop, buyer, item=item, attributes=size)
    return buyer


def post(client: TestClient, slug: str, **extra: Any) -> Any:
    return client.post(
        f"{API}/products/{slug}/reviews", json={**GOOD, **extra}, headers=csrf_headers(client)
    )


def fit_of(client: TestClient, slug: str = SHOES) -> Any:
    return client.get(f"{API}/products/{slug}").json()["fit"]


def test_a_review_says_how_the_size_fits(
    as_user: AsUser, db_session: Session, shop: dict[str, Any]
) -> None:
    client = as_user(received(db_session, shop))

    assert client.get(f"{API}/products/{SHOES}/reviews/mine").json()["size"] == "EU 42"
    response = post(client, SHOES, fit="small")

    assert response.status_code == 201, response.text
    (shown,) = client.get(f"{API}/products/{SHOES}/reviews").json()["items"]
    assert (shown["size"], shown["fit"]) == ("EU 42", "small")


def test_the_answer_is_optional_and_can_change(
    as_user: AsUser, db_session: Session, shop: dict[str, Any]
) -> None:
    client = as_user(received(db_session, shop))
    review = post(client, SHOES).json()
    assert (review["size"], review["fit"]) == ("EU 42", None)

    def change(**changes: Any) -> Any:
        url = f"{API}/reviews/{review['id']}"
        return client.patch(url, json=changes, headers=csrf_headers(client)).json()["fit"]

    assert change(fit="large") == "large"
    assert change(rating=5) == "large"  # not mentioned, so not changed
    assert change(fit=None) is None


def test_a_product_without_sizes_has_no_fit(
    as_user: AsUser, db_session: Session, shop: dict[str, Any]
) -> None:
    client = as_user(received(db_session, shop, "kettle"))

    assert client.get(f"{API}/products/{KETTLE}/reviews/mine").json()["size"] is None
    refused = post(client, KETTLE, fit="small")

    assert refused.status_code == 400
    assert refused.json()["code"] == "review_without_size"


def test_a_review_from_before_sizes_were_kept_learns_its_size(
    as_user: AsUser, db_session: Session, shop: dict[str, Any]
) -> None:
    client = as_user(received(db_session, shop))
    review = post(client, SHOES).json()
    saved = db_session.get(Review, uuid.UUID(review["id"]))
    assert saved is not None
    saved.size = None
    db_session.commit()

    assert client.get(f"{API}/products/{SHOES}/reviews/mine").json()["size"] == "EU 42"
    changed = client.patch(
        f"{API}/reviews/{review['id']}", json={"fit": "right"}, headers=csrf_headers(client)
    )

    assert (changed.json()["size"], changed.json()["fit"]) == ("EU 42", "right")


class TestSummary:
    @pytest.mark.parametrize(
        ("answers", "expected"),
        [
            (["right", "small"], None),  # two answers say little
            (["right", "right", "small"], ("right", 2, 1, 0)),
            (["small", "small", "small", "large"], ("small", 0, 3, 1)),
            (["large", "large", "small", "right"], ("mixed", 1, 1, 2)),  # no more than half
            (["right", "right", None, None], None),
        ],
    )
    def test_from_three_answers_on(
        self,
        as_user: AsUser,
        db_session: Session,
        shop: dict[str, Any],
        answers: list[str | None],
        expected: tuple[str, int, int, int] | None,
    ) -> None:
        for answer in answers:
            client = as_user(received(db_session, shop))
            assert post(client, SHOES, fit=answer).status_code == 201

        fit = fit_of(client)

        found = fit and (fit["verdict"], fit["right"], fit["small"], fit["large"])
        assert found == expected

    def test_only_published_reviews_count(
        self, as_user: AsUser, db_session: Session, shop: dict[str, Any]
    ) -> None:
        for _ in range(3):
            client = as_user(received(db_session, shop))
            last = post(client, SHOES, fit="right").json()
        assert fit_of(client)["right"] == 3

        client.delete(f"{API}/reviews/{last['id']}", headers=csrf_headers(client))

        assert fit_of(client) is None
        assert db_session.scalars(select(Review.status)).all() == [ReviewStatus.PUBLISHED] * 2


def test_the_shop_and_the_buyers_own_data_show_it(
    as_user: AsUser, db_session: Session, shop: dict[str, Any]
) -> None:
    buyer = as_user(received(db_session, shop))
    post(buyer, SHOES, fit="small")

    (seen,) = as_user(shop["SA"]).get(f"{API}/seller/reviews").json()["items"]
    (own,) = buyer.get(f"{API}/auth/me/export").json()["reviews"]

    assert (seen["size"], seen["fit"]) == ("EU 42", "small")
    assert (own["size"], own["fit"]) == ("EU 42", "small")
