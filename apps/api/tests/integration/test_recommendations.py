"""Recommendations (ADR 0018): what the recommender is told, what is shown, and the fallback."""

import logging
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import ml
from app.modules.catalog import season
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.users.models import UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import login, make_user
from tests.integration.test_orders import add, place

API = "/api/v1"
SHOES = "mens-fashion-footwear"
LOGGER = "app.modules.recommendations.service"


@pytest.fixture
def shop(db_session: Session) -> dict[str, uuid.UUID]:
    """Four shoes (one sold out) and two kitchen things, from one seller in Kathmandu."""
    kitchen = {"category": "Home & Lifestyle", "subcategory": "Kitchen"}
    import_catalogue(
        db_session,
        [seller("SA")],
        [
            product("P1", name="Running shoe", offers=[offer("SA", 300_000)]),
            product("P2", name="Trail shoe", offers=[offer("SA", 350_000)]),
            product("P3", name="Sandal", offers=[offer("SA", 90_000)]),
            product("P4", name="Boot", offers=[offer("SA", 600_000, stock=0)]),
            product("P5", name="Kettle", offers=[offer("SA", 200_000)], **kitchen),
            product("P6", name="Pan", offers=[offer("SA", 150_000)], **kitchen),
        ],
        demo_password="test-password-123",
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    return dict(rows)  # type: ignore[arg-type]


def slug(ref: str) -> str:
    return f"product-{ref.lower()}"


def pick(ref: str, reason: str, because: str) -> dict[str, Any]:
    return {"slug": slug(ref), "score": 0.5, "reason": reason, "because": slug(because)}


class Recommender:
    """Stands in for the ML service: records what it was asked and gives a set answer."""

    def __init__(self, answer: dict[str, Any] | Exception) -> None:
        self.answer = answer
        self.calls: list[tuple[dict[str, Any], int]] = []

    def __call__(self, path: str, payload: dict[str, Any], *, timeout_ms: int) -> dict[str, Any]:
        if path != "/v1/recommend":  # the COD risk scorer, when an order is placed
            raise ml.MlUnavailable("not this one")
        self.calls.append((payload, timeout_ms))
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


@pytest.fixture
def recommender(monkeypatch: pytest.MonkeyPatch) -> Recommender:
    fake = Recommender({"items": [], "model_version": "recommender-1.0.0-test"})
    monkeypatch.setattr(ml, "post_json", fake)
    return fake


def shown(body: dict[str, Any]) -> list[tuple[str, str]]:
    return [(i["product"]["slug"], i["reason"]) for i in body["items"]]


class TestProductPage:
    def test_model_picks_come_first_then_the_fallback_fills_up(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        recommender.answer = {
            "items": [
                pick("P5", "chosen_together", "P1"),
                pick("P4", "similar", "P1"),  # sold out: left out
                {**pick("P1", "similar", "P1"), "slug": "no-such-product"},  # not in the shop
                pick("P2", "similar", "P1"),
                pick("P1", "similar", "P1"),  # the product itself
                pick("P6", "loved_it", "P1"),  # a reason the web app has no words for
            ],
            "model_version": "recommender-1.0.0-test",
        }
        r = client.get(f"{API}/products/{slug('P1')}/recommendations", params={"limit": 4})
        assert r.status_code == 200, r.text
        body = r.json()

        [(payload, timeout_ms)] = recommender.calls
        assert payload == {
            "touches": [{"slug": slug("P1"), "kind": "view"}],
            "exclude": [slug("P1")],
            "k": 8,
        }
        assert timeout_ms == 300  # AGENTS.md 9.5
        assert shown(body) == [
            (slug("P5"), "chosen_together"),
            (slug("P2"), "similar"),
            (slug("P3"), "more_in_category"),  # the only other shoe in stock
            (slug("P6"), "new_arrival"),  # nothing has sold yet, so the newest product
        ]
        assert body["items"][0]["because"] == {
            "slug": slug("P1"),
            "name_en": "Running shoe",
            "name_ne": "जुत्ता",
        }
        assert body["items"][2]["because"] is None
        assert body["fallback"] is False
        assert body["model_version"] == "recommender-1.0.0-test"

    @pytest.mark.parametrize(
        ("answer", "logged"),
        [
            (ml.MlUnavailable("timed out"), "Recommender unavailable (timed out)"),
            ({"items": [{"slug": "x"}], "model_version": "v"}, "Recommender answer not understood"),
            ({"items": None, "model_version": "v"}, "Recommender answer not understood"),
        ],
    )
    def test_falls_back_to_the_category_when_the_model_cannot_answer(
        self,
        client: TestClient,
        shop: dict[str, uuid.UUID],
        recommender: Recommender,
        caplog: pytest.LogCaptureFixture,
        answer: Any,
        logged: str,
    ) -> None:
        recommender.answer = answer
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            body = client.get(f"{API}/products/{slug('P1')}/recommendations").json()
        assert logged in caplog.text
        assert body["fallback"] is True
        assert body["model_version"] is None
        assert shown(body) == [
            (slug("P3"), "more_in_category"),
            (slug("P2"), "more_in_category"),
            (slug("P6"), "new_arrival"),
            (slug("P5"), "new_arrival"),
        ]

    def test_without_an_ml_service_it_is_the_fallback(
        self, client: TestClient, shop: dict[str, uuid.UUID]
    ) -> None:
        # Tests run with ML_SERVICE_URL empty, as the end-to-end test does.
        body = client.get(f"{API}/products/{slug('P5')}/recommendations").json()
        assert body["fallback"] is True
        assert shown(body)[0] == (slug("P6"), "more_in_category")

    def test_best_sellers_lead_the_fallback(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        recommender.answer = ml.MlUnavailable("down")
        add(client, shop["P2"], quantity=2)
        add(client, shop["P5"])
        assert place(client).status_code == 201

        body = client.get(f"{API}/products/{slug('P1')}/recommendations").json()
        assert shown(body)[:3] == [
            (slug("P2"), "more_in_category"),  # sold, so ahead of the newer sandal
            (slug("P3"), "more_in_category"),
            (slug("P5"), "popular"),  # sold, outside the category
        ]

    def test_unknown_product(self, client: TestClient, shop: dict[str, uuid.UUID]) -> None:
        assert client.get(f"{API}/products/nope/recommendations").status_code == 404

    @pytest.mark.parametrize("limit", [0, 21])
    def test_limit_is_bounded(
        self, client: TestClient, shop: dict[str, uuid.UUID], limit: int
    ) -> None:
        r = client.get(f"{API}/products/{slug('P1')}/recommendations", params={"limit": limit})
        assert r.status_code == 422


class TestForAShopper:
    def test_a_new_guest_gets_popular_products_without_asking_the_model(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        body = client.get(f"{API}/recommendations", params={"limit": 3}).json()
        assert recommender.calls == []
        assert body["fallback"] is False
        assert [reason for _, reason in shown(body)] == ["new_arrival"] * 3

    @pytest.mark.parametrize(("limit", "status"), [(0, 422), (30, 200), (31, 422)])
    def test_the_home_page_may_ask_for_thirty(
        self, client: TestClient, shop: dict[str, uuid.UUID], limit: int, status: int
    ) -> None:
        response = client.get(f"{API}/recommendations", params={"limit": limit})
        assert response.status_code == status

    def test_places_left_go_to_categories_that_are_not_in_the_row_yet(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        add(client, shop["P5"])
        assert place(client).status_code == 201
        client.cookies.clear()  # somebody else looks at the shop

        body = client.get(f"{API}/recommendations", params={"limit": 3}).json()
        assert shown(body) == [
            (slug("P5"), "popular"),
            (slug("P3"), "new_arrival"),  # a shoe, although the pan came later
            (slug("P2"), "new_arrival"),
        ]

    def test_a_guest_cart_and_recently_viewed_products(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        add(client, shop["P1"])
        recommender.answer = {
            "items": [pick("P1", "similar", "P5"), pick("P6", "chosen_together", "P5")],
            "model_version": "recommender-1.0.0-test",
        }
        params = {"seen": [slug("P5"), slug("P5"), slug("P3")], "limit": 3}
        body = client.get(f"{API}/recommendations", params=params).json()

        [(payload, _)] = recommender.calls
        assert payload["touches"] == [
            {"slug": slug("P1"), "kind": "cart"},
            {"slug": slug("P5"), "kind": "view"},
            {"slug": slug("P3"), "kind": "view"},
        ]
        assert payload["exclude"] == [slug("P1")]  # already in the cart
        # P1 is in the cart and P5, P3 were just viewed, so none of them is shown again; the
        # fallback starts with the most touched category, shoes, and nothing else is left.
        assert shown(body) == [(slug("P6"), "chosen_together"), (slug("P2"), "more_in_category")]

    def test_a_buyer_s_orders_count_as_purchases(
        self,
        client: TestClient,
        db_session: Session,
        shop: dict[str, uuid.UUID],
        recommender: Recommender,
    ) -> None:
        login(client, make_user(db_session))
        add(client, shop["P5"])
        assert place(client).status_code == 201
        client.get(f"{API}/recommendations")
        [(payload, _)] = recommender.calls
        assert payload["touches"] == [{"slug": slug("P5"), "kind": "purchase"}]
        assert payload["exclude"] == [slug("P5")]

    def test_only_buyers_and_guests(self, client: TestClient, db_session: Session) -> None:
        login(client, make_user(db_session, UserRole.SELLER))
        assert client.get(f"{API}/recommendations").status_code == 403

    @pytest.mark.parametrize("seen", [["Not A Slug"], [f"p-{n}" for n in range(21)], ["x" * 161]])
    def test_recently_viewed_is_checked(
        self, client: TestClient, shop: dict[str, uuid.UUID], seen: list[str]
    ) -> None:
        assert client.get(f"{API}/recommendations", params={"seen": seen}).status_code == 422


class TestEdges:
    def test_a_full_model_list_needs_no_fallback(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        recommender.answer = {
            "items": [pick("P5", "chosen_together", "P1"), pick("P2", "similar", "P1")],
            "model_version": "recommender-1.0.0-test",
        }
        body = client.get(f"{API}/products/{slug('P1')}/recommendations", params={"limit": 2})
        assert shown(body.json()) == [(slug("P5"), "chosen_together"), (slug("P2"), "similar")]

    def test_the_category_alone_can_fill_the_list(
        self, client: TestClient, shop: dict[str, uuid.UUID]
    ) -> None:
        body = client.get(f"{API}/products/{slug('P1')}/recommendations", params={"limit": 1})
        assert shown(body.json()) == [(slug("P3"), "more_in_category")]

    def test_a_guest_s_orders_count_as_purchases(
        self, client: TestClient, shop: dict[str, uuid.UUID], recommender: Recommender
    ) -> None:
        add(client, shop["P2"])
        assert place(client).status_code == 201
        client.get(f"{API}/recommendations", params={"seen": ["gone-from-the-shop"]})
        [(payload, _)] = recommender.calls
        assert payload["touches"] == [
            {"slug": slug("P2"), "kind": "purchase"},
            {"slug": "gone-from-the-shop", "kind": "view"},  # the model may still know it
        ]

    def test_of_the_best_sellers_local_ones_lead_and_out_of_season_ones_close(
        self,
        client: TestClient,
        db_session: Session,
        shop: dict[str, uuid.UUID],
        recommender: Recommender,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        monkeypatch.setattr(season, "month_now", lambda: 12)
        import_catalogue(
            db_session,
            [seller("SA")],
            [
                product("AC", offers=[offer("SA", 900_000)], kind="ac"),
                product("TEA", offers=[offer("SA", 40_000)], local=True),
            ],
            demo_password="test-password-123",
        )
        ids = {
            ref: db_session.scalars(
                select(Offer.id).join(ProductVariant).join(Product).where(Product.slug == slug(ref))
            ).one()
            for ref in ("AC", "TEA")
        }
        add(client, ids["AC"], quantity=3)
        add(client, shop["P5"], quantity=2)
        add(client, ids["TEA"])
        assert place(client).status_code == 201
        client.cookies.clear()

        body = client.get(f"{API}/recommendations", params={"limit": 3}).json()
        assert shown(body) == [
            (slug("TEA"), "popular"),  # made in Nepal
            (slug("P5"), "popular"),
            (slug("AC"), "popular"),  # sold most, but nobody buys one in December
        ]
        assert [i["product"]["is_local_product"] for i in body["items"]] == [True, False, False]
