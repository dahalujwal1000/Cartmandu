"""Verified-purchase reviews and helpful votes (R18, ADR 0014)."""

import uuid
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.escrow import service as escrow
from app.modules.escrow.models import Order, OrderStatus, PaymentMethod
from app.modules.reviews.models import Review, ReviewStatus
from app.modules.reviews.service import short_name
from app.modules.users.models import User
from app.modules.users.service import UserRole, find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, login, make_user

API = "/api/v1"
SLUG = "product-k1"
GOOD = {"rating": 5, "title": "Boils fast", "body": "Boils a litre in about four minutes."}


@pytest.fixture
def shop(db_session: Session) -> dict[str, Any]:
    sa = seller("SA")
    import_catalogue(
        db_session,
        [sa],
        [
            product("K1", name="Kettle", offers=[offer("SA", 200_000, stock=8)]),
            product("S1", name="Socks", offers=[offer("SA", 50_000, stock=8)]),
        ],
        demo_password=DEFAULT_PASSWORD,
    )

    def offer_of(ref: str) -> uuid.UUID:
        found = db_session.scalar(
            select(Offer.id)
            .join(ProductVariant, ProductVariant.id == Offer.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(Product.external_ref == ref)
        )
        assert found is not None
        return found

    return {
        "kettle": offer_of("K1"),
        "socks": offer_of("S1"),
        "SA": find_by_email(db_session, sa.email),
    }


def buy(
    session: Session,
    shop: dict[str, Any],
    buyer: User,
    *,
    item: str = "kettle",
    status: OrderStatus = OrderStatus.COMPLETED,
    attributes: dict[str, str] | None = None,
) -> Order:
    """An order for one item, put straight into `status` (setup only: the app itself changes
    order state through escrow transitions)."""
    checkout = escrow.create_checkout(
        session,
        escrow.NewCheckout(
            buyer_id=buyer.id,
            guest_token_hash=None,
            idempotency_key=f"test-{uuid.uuid4()}",
            address={"district": "Lalitpur"},
            payment_method=PaymentMethod.COD,
            orders=[
                escrow.NewOrder(
                    seller_id=shop["SA"].id,
                    ships_from_district="Kathmandu",
                    subtotal_paisa=200_000,
                    delivery_fee_paisa=0,
                    earliest_date=date(2026, 12, 9),
                    latest_date=date(2026, 12, 10),
                    risk_level=None,
                    deposit_paisa=0,
                    items=[
                        escrow.NewItem(
                            offer_id=shop[item],
                            product_slug=f"product-{'k1' if item == 'kettle' else 's1'}",
                            name_en=item,
                            name_ne=None,
                            variant_attributes=attributes or {},
                            image=None,
                            unit_price_paisa=200_000,
                            quantity=1,
                        )
                    ],
                )
            ],
        ),
    )
    order = checkout.orders[0]
    session.execute(update(Order).where(Order.id == order.id).values(status=status))
    session.commit()
    return order


@pytest.fixture
def as_user(app: FastAPI, db_session: Session) -> Iterator[Callable[[User], TestClient]]:
    app.dependency_overrides[get_db] = lambda: db_session
    opened: list[TestClient] = []

    def make(user: User) -> TestClient:
        c = TestClient(app)
        c.__enter__()
        opened.append(c)
        login(c, user)
        return c

    yield make
    for c in opened:
        c.__exit__(None, None, None)
    app.dependency_overrides.clear()


def named(session: Session, name: str, role: UserRole = UserRole.BUYER) -> User:
    user = make_user(session, role)
    user.full_name = name
    session.commit()
    return user


def write(c: TestClient, body: dict[str, Any] | None = None, slug: str = SLUG) -> Any:
    return c.post(f"{API}/products/{slug}/reviews", json=body or GOOD, headers=csrf_headers(c))


class TestWriting:
    def test_a_buyer_who_received_it_can_review_once(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        maya = named(db_session, "Maya Gurung")
        buy(db_session, shop, maya)
        c = as_user(maya)

        before = c.get(f"{API}/products/{SLUG}/reviews/mine").json()
        first = write(c)
        second = write(c)
        after = c.get(f"{API}/products/{SLUG}/reviews/mine").json()

        assert before == {
            "can_review": True,
            "review": None,
            "helpful_review_ids": [],
            "size": None,
        }
        assert first.status_code == 201, first.text
        body = first.json()
        assert body["author_name"] == "Maya G."
        assert body["verified_purchase"] is True
        assert (body["rating"], body["title"], body["helpful_count"]) == (5, "Boils fast", 0)
        assert second.status_code == 409
        assert second.json()["code"] == "review_exists"
        assert after["can_review"] is False
        assert after["review"]["id"] == body["id"]

    @pytest.mark.parametrize(
        "status",
        [OrderStatus.SHIPPED, OrderStatus.DELIVERED_AWAITING_OTP, OrderStatus.CANCELLED],
    )
    def test_an_order_not_completed_does_not_count(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        status: OrderStatus,
    ) -> None:
        buyer = make_user(db_session)
        buy(db_session, shop, buyer, status=status)
        c = as_user(buyer)

        r = write(c)

        assert r.status_code == 403
        assert r.json()["code"] == "review_not_purchased"
        assert c.get(f"{API}/products/{SLUG}/reviews/mine").json()["can_review"] is False

    def test_buying_another_product_does_not_count(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = make_user(db_session)
        buy(db_session, shop, buyer, item="socks")

        assert write(as_user(buyer)).status_code == 403

    def test_someone_elses_order_does_not_count(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buy(db_session, shop, make_user(db_session))

        assert write(as_user(make_user(db_session))).status_code == 403

    @pytest.mark.parametrize("role", [UserRole.SELLER, UserRole.RIDER, UserRole.ADMIN])
    def test_only_buyers_review(
        self, db_session: Session, as_user: Callable[[User], TestClient], role: UserRole
    ) -> None:
        c = as_user(make_user(db_session, role))

        assert write(c).status_code == 403

    def test_signed_out_cannot_write(self, client: TestClient, shop: dict[str, Any]) -> None:
        assert client.post(f"{API}/products/{SLUG}/reviews", json=GOOD).status_code == 401

    @pytest.mark.parametrize(
        "body",
        [
            {"rating": 0, "body": "Long enough text here."},
            {"rating": 6, "body": "Long enough text here."},
            {"rating": 4, "body": "short"},
            {"rating": 4, "body": "x" * 2001},
            {"rating": 4, "title": "t" * 121, "body": "Long enough text here."},
        ],
    )
    def test_checks_the_fields(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        body: dict[str, Any],
    ) -> None:
        buyer = make_user(db_session)
        buy(db_session, shop, buyer)

        assert write(as_user(buyer), body).status_code == 422

    def test_unknown_product(
        self, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        assert write(as_user(make_user(db_session)), slug="no-such-thing").status_code == 404

    def test_edit_and_delete_own_review(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = make_user(db_session)
        buy(db_session, shop, buyer)
        c = as_user(buyer)
        review_id = write(c).json()["id"]

        edited = c.patch(
            f"{API}/reviews/{review_id}",
            json={"rating": 3, "title": ""},
            headers=csrf_headers(c),
        )
        deleted = c.delete(f"{API}/reviews/{review_id}", headers=csrf_headers(c))

        assert edited.status_code == 200
        assert (edited.json()["rating"], edited.json()["title"]) == (3, None)
        assert edited.json()["body"] == GOOD["body"]
        assert edited.json()["edited_at"] is not None
        assert deleted.status_code == 204
        assert c.get(f"{API}/products/{SLUG}/reviews/mine").json()["can_review"] is True

    def test_cannot_touch_someone_elses_review(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        author = make_user(db_session)
        buy(db_session, shop, author)
        review_id = write(as_user(author)).json()["id"]
        other = as_user(make_user(db_session))

        edit = other.patch(
            f"{API}/reviews/{review_id}", json={"rating": 1}, headers=csrf_headers(other)
        )
        delete = other.delete(f"{API}/reviews/{review_id}", headers=csrf_headers(other))

        assert edit.status_code == 404
        assert delete.status_code == 404
        assert db_session.get(Review, uuid.UUID(review_id)) is not None


class TestReading:
    def test_summary_sorting_filter_and_paging(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        client: TestClient,
    ) -> None:
        ids = []
        for n, rating in enumerate([5, 4, 4, 1]):
            buyer = named(db_session, f"Buyer{n} Test")
            buy(db_session, shop, buyer)
            ids.append(
                write(as_user(buyer), {"rating": rating, "body": f"Review number {n}."}).json()[
                    "id"
                ]
            )
        # One test transaction gives every row the same now(); space them a minute apart.
        for n, review_id in enumerate(ids):
            db_session.execute(
                update(Review)
                .where(Review.id == review_id)
                .values(created_at=datetime(2026, 12, 1, 10, n, tzinfo=UTC))
            )
        db_session.commit()
        voter = make_user(db_session)
        v = as_user(voter)
        v.put(f"{API}/reviews/{ids[3]}/helpful", headers=csrf_headers(v))

        page = client.get(f"{API}/products/{SLUG}/reviews", params={"limit": 3}).json()
        recent = client.get(f"{API}/products/{SLUG}/reviews", params={"sort": "recent"}).json()
        fours = client.get(f"{API}/products/{SLUG}/reviews", params={"rating": 4}).json()

        assert page["summary"] == {"count": 4, "average": 3.5, "stars": [1, 0, 0, 2, 1]}
        assert page["items"][0]["id"] == ids[3]  # most helpful first
        assert page["next_offset"] == 3
        assert page["total"] == 4
        assert [r["id"] for r in recent["items"]] == list(reversed(ids))
        assert fours["total"] == 2
        assert {r["rating"] for r in fours["items"]} == {4}

    def test_no_reviews_yet(self, client: TestClient, shop: dict[str, Any]) -> None:
        r = client.get(f"{API}/products/{SLUG}/reviews").json()

        assert r == {
            "summary": {"count": 0, "average": None, "stars": [0, 0, 0, 0, 0]},
            "items": [],
            "total": 0,
            "next_offset": None,
        }

    def test_hidden_reviews_are_not_listed(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        client: TestClient,
    ) -> None:
        buyer = make_user(db_session)
        buy(db_session, shop, buyer)
        review_id = write(as_user(buyer)).json()["id"]
        db_session.execute(
            update(Review).where(Review.id == review_id).values(status=ReviewStatus.HIDDEN)
        )
        db_session.commit()

        r = client.get(f"{API}/products/{SLUG}/reviews").json()

        assert r["summary"]["count"] == 0
        assert r["items"] == []

    def test_unknown_product(self, client: TestClient) -> None:
        assert client.get(f"{API}/products/nope/reviews").status_code == 404

    @pytest.mark.parametrize(
        ("full", "short"),
        [
            ("Maya Gurung", "Maya G."),
            ("Sita", "Sita"),
            ("Ram  Bahadur  thapa", "Ram T."),
            ("", "Cartmandu shopper"),
        ],
    )
    def test_names_are_shortened(self, full: str, short: str) -> None:
        assert short_name(full) == short


class TestHelpful:
    def review(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> tuple[str, TestClient]:
        author = make_user(db_session)
        buy(db_session, shop, author)
        c = as_user(author)
        return write(c).json()["id"], c

    def test_vote_once_and_take_it_back(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        review_id, _ = self.review(db_session, shop, as_user)
        v = as_user(make_user(db_session))
        url = f"{API}/reviews/{review_id}/helpful"

        first = v.put(url, headers=csrf_headers(v)).json()
        again = v.put(url, headers=csrf_headers(v)).json()
        mine = v.get(f"{API}/products/{SLUG}/reviews/mine").json()
        back = v.delete(url, headers=csrf_headers(v)).json()
        back_again = v.delete(url, headers=csrf_headers(v)).json()

        assert first == {"helpful_count": 1, "voted": True}
        assert again == {"helpful_count": 1, "voted": True}
        assert mine["helpful_review_ids"] == [review_id]
        assert back == {"helpful_count": 0, "voted": False}
        assert back_again == {"helpful_count": 0, "voted": False}

    def test_not_your_own(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        review_id, author = self.review(db_session, shop, as_user)

        r = author.put(f"{API}/reviews/{review_id}/helpful", headers=csrf_headers(author))

        assert r.status_code == 403
        assert r.json()["code"] == "review_own_vote"

    def test_needs_a_buyer_and_csrf(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        client: TestClient,
    ) -> None:
        review_id, _ = self.review(db_session, shop, as_user)
        url = f"{API}/reviews/{review_id}/helpful"
        seller = as_user(make_user(db_session, UserRole.SELLER))
        buyer = as_user(make_user(db_session))

        assert client.put(url).status_code == 401
        assert seller.put(url, headers=csrf_headers(seller)).status_code == 403
        assert buyer.put(url).status_code == 403  # no CSRF header

    def test_unknown_review(
        self, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        v = as_user(make_user(db_session))

        r = v.put(f"{API}/reviews/{uuid.uuid4()}/helpful", headers=csrf_headers(v))

        assert r.status_code == 404
