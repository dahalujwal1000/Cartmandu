"""COD risk at checkout (ADR 0017): what the scorer is told, what is kept, and the fallback."""

import logging
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.checkout import risk
from app.modules.checkout import service as checkout_service
from app.modules.escrow import service as escrow
from app.modules.escrow.models import Checkout, Order, RiskLevel
from app.modules.escrow.models import OrderStatus as S
from tests.factories.users import login, make_user
from tests.integration.test_escrow import World, cod_pending, completed, failed, move, world
from tests.integration.test_orders import ADDRESS, add, headers, mock_payments, offers, place

API = "/api/v1"
__all__ = ["mock_payments", "offers", "world"]  # fixtures used here


class Scorer:
    """Stands in for the ML service: records what it was asked and gives a set answer."""

    def __init__(self, answer: risk.CodRisk) -> None:
        self.answer = answer
        self.calls: list[risk.CodRiskInput] = []

    def __call__(self, features: risk.CodRiskInput) -> risk.CodRisk:
        self.calls.append(features)
        return self.answer


LOW = risk.CodRisk(RiskLevel.LOW, False, 0.05, (), "cod_risk-1.0.0-test")
MEDIUM = risk.CodRisk(
    RiskLevel.MEDIUM, False, 0.3, ("guest_checkout", "distant_area"), "cod_risk-1.0.0-test"
)


@pytest.fixture
def scorer(monkeypatch: pytest.MonkeyPatch) -> Scorer:
    fake = Scorer(LOW)
    monkeypatch.setattr(risk, "score", fake)
    return fake


def _quote(client: TestClient, address: dict[str, Any] = ADDRESS) -> Any:
    r = client.post(f"{API}/checkout/quote", json={"address": address}, headers=headers(client))
    assert r.status_code == 200, r.text
    return r.json()


def _orders(session: Session, placed: Any) -> list[Order]:
    session.expire_all()
    checkout_id = uuid.UUID(placed.json()["checkout_id"])
    return list(session.scalars(select(Order).where(Order.checkout_id == checkout_id)))


class TestWhatTheScorerIsTold:
    def test_a_guest(
        self, client: TestClient, scorer: Scorer, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        add(client, offers["O2"], quantity=1)
        body = _quote(client)

        [features] = scorer.calls
        assert features == risk.CodRiskInput(
            order_value_paisa=body["total_paisa"],
            item_count=2,
            zone="local",
            account_age_days=0,
            is_guest=True,
            phone_verified=False,
            prior_completed=0,
            prior_failed=0,
            address_flags=0,
            night_order=features.night_order,  # depends on the clock; see the unit tests
        )

    def test_a_signed_in_buyer_with_history_and_a_thin_address(
        self,
        client: TestClient,
        db_session: Session,
        scorer: Scorer,
        offers: dict[str, uuid.UUID],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        buyer = make_user(db_session)
        login(client, buyer)
        asked: list[tuple[uuid.UUID | None, str]] = []

        def history(session: Session, *, buyer_id: uuid.UUID | None, phone: str) -> tuple[int, int]:
            asked.append((buyer_id, phone))
            return 4, 1

        monkeypatch.setattr(checkout_service.escrow_service, "delivery_history", history)
        add(client, offers["O1"], quantity=2)
        thin = {**ADDRESS, "district": "Kaski", "province": "Gandaki", "municipality": "Pokhara"}
        thin.pop("tole")
        thin.pop("landmark")
        _quote(client, thin)

        [features] = scorer.calls
        assert asked == [(buyer.id, ADDRESS["phone"])]
        assert (features.is_guest, features.phone_verified) == (False, False)
        assert features.account_age_days == 0  # made just now
        assert (features.prior_completed, features.prior_failed) == (4, 1)
        assert features.item_count == 2
        assert features.zone == "city"  # Kathmandu to Pokhara
        assert features.address_flags == 2  # no tole, no landmark

    def test_not_asked_when_cash_on_delivery_is_impossible(
        self, client: TestClient, scorer: Scorer, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        humla = {**ADDRESS, "province": "Karnali", "district": "Humla", "municipality": "Simkot"}
        body = _quote(client, humla)
        assert body["payment_options"][0]["reason"] == "cod_not_in_area"
        assert scorer.calls == []


class TestWhatIsKept:
    def test_the_scorers_answer_is_stored_on_each_order(
        self,
        client: TestClient,
        db_session: Session,
        scorer: Scorer,
        offers: dict[str, uuid.UUID],
    ) -> None:
        scorer.answer = MEDIUM
        add(client, offers["O1"])
        add(client, offers["O2"])
        r = place(client)
        assert r.status_code == 201, r.text

        orders = _orders(db_session, r)
        assert len(orders) == 2
        for order in orders:
            assert order.risk_level is RiskLevel.MEDIUM and order.risk_fallback is False
            assert order.risk_score == pytest.approx(0.3)
            assert order.risk_reasons == ["guest_checkout", "distant_area"]
            assert order.risk_model == "cod_risk-1.0.0-test"
            assert order.deposit_paisa == 0  # only high risk pays a deposit

    def test_a_low_risk_order_has_no_deposit_and_no_reasons(
        self, client: TestClient, db_session: Session, scorer: Scorer, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        assert _quote(client)["payment_options"][0]["deposit_paisa"] == 0
        r = place(client)
        [order] = _orders(db_session, r)
        assert order.risk_level is RiskLevel.LOW
        assert order.risk_reasons == []

    @pytest.mark.usefixtures("mock_payments")
    def test_prepaid_orders_keep_no_risk(
        self, client: TestClient, db_session: Session, scorer: Scorer, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        r = place(client, "esewa")
        assert r.status_code == 201, r.text
        [order] = _orders(db_session, r)
        assert order.risk_level is None and order.risk_score is None
        assert order.risk_reasons is None and order.risk_model is None


class TestFallback:
    def test_no_scorer_means_medium_and_a_warning(
        self,
        client: TestClient,
        db_session: Session,
        offers: dict[str, uuid.UUID],
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        # Tests run with ML_SERVICE_URL empty, the same path as the service being down.
        add(client, offers["O1"])
        with caplog.at_level(logging.WARNING, logger="app.modules.checkout.risk"):
            r = place(client)
        assert r.status_code == 201, r.text
        [order] = _orders(db_session, r)
        assert order.risk_level is RiskLevel.MEDIUM and order.risk_fallback is True
        assert order.risk_score is None and order.risk_reasons is None
        assert order.risk_model is None
        assert "treating the order as medium risk" in caplog.text


class TestDeliveryHistory:
    def test_counts_completed_and_failed_orders_of_the_account(self, world: World) -> None:
        completed(world)
        completed(world)
        failed(world)
        move(world, cod_pending(world), S.CANCELLED, world.seller)
        buyer_id = world.buyer.user_id
        assert escrow.delivery_history(world.session, buyer_id=buyer_id, phone="9811111111") == (
            2,
            1,
        )

    def test_a_guest_is_known_by_phone(self, world: World) -> None:
        order = completed(world)
        world.session.execute(
            update(Checkout)
            .where(Checkout.id == order.checkout_id)
            .values(address_snapshot={"district": "Lalitpur", "phone": "9822222222"})
        )
        assert escrow.delivery_history(world.session, buyer_id=None, phone="9822222222") == (1, 0)
        assert escrow.delivery_history(world.session, buyer_id=None, phone="9833333333") == (0, 0)
