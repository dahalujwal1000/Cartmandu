"""Demand forecasts and restock suggestions (R26, ADR 0020; AGENTS.md 9.5: batch, last known
value and no alert when the forecaster is unavailable)."""

import logging
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import ml
from app.modules.catalog.models import Offer
from app.modules.escrow.models import Order, OrderStatus
from app.modules.forecasts import service
from app.modules.forecasts.models import DemandForecast
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.integration.test_reviews import API, as_user, buy, named, shop

__all__ = ["as_user", "shop"]  # fixtures used here
NOW = datetime(2026, 12, 9, 6, 0, tzinfo=UTC)  # 11:45 in Kathmandu
YESTERDAY = date(2026, 12, 8)
LOGGER = "app.modules.forecasts.service"


def answer(daily: float = 2.0, reorder_point: float = 20.0, horizon: int = 14) -> dict[str, Any]:
    return {
        "forecast": [
            {"date": (YESTERDAY + timedelta(days=i + 1)).isoformat(), "units": daily}
            for i in range(horizon)
        ],
        "expected_units": daily * horizon,
        "restock": {
            "needed": True,
            "quantity": 0,
            "reorder_point": reorder_point,
            "days_of_cover": 1,
        },
        "model_version": "forecast-1.0.0-test",
    }


class Forecaster:
    def __init__(self) -> None:
        self.reply: dict[str, Any] | Exception = answer()
        self.calls: list[tuple[dict[str, Any], int]] = []

    def __call__(self, path: str, payload: dict[str, Any], *, timeout_ms: int) -> dict[str, Any]:
        assert path == "/v1/forecast"
        self.calls.append((payload, timeout_ms))
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


@pytest.fixture
def forecaster(monkeypatch: pytest.MonkeyPatch) -> Forecaster:
    fake = Forecaster()
    monkeypatch.setattr(ml, "post_json", fake)
    return fake


@pytest.fixture
def listed(db_session: Session, shop: dict[str, Any]) -> dict[str, Any]:
    """Both listings went on sale ten days ago (Kathmandu); the kettle sold on two days."""
    db_session.execute(update(Offer).values(created_at=NOW - timedelta(days=10)))
    buyer = named(db_session, "Maya Gurung")
    for days_ago, status in (
        (3, OrderStatus.COMPLETED),
        (1, OrderStatus.PAID_HELD),
        (1, OrderStatus.CANCELLED),
    ):
        order = buy(db_session, shop, buyer, status=status)
        db_session.execute(
            update(Order)
            .where(Order.id == order.id)
            .values(created_at=NOW - timedelta(days=days_ago))
        )
    db_session.commit()
    return shop


def row(session: Session, offer_id: Any) -> DemandForecast | None:
    session.expire_all()
    return session.scalar(select(DemandForecast).where(DemandForecast.offer_id == offer_id))


def seller_client(as_user: Callable[[User], TestClient], shop: dict[str, Any]) -> TestClient:
    return as_user(shop["SA"])


class TestBatch:
    def test_each_listing_sends_its_sales_since_it_went_on_sale(
        self, db_session: Session, listed: dict[str, Any], forecaster: Forecaster
    ) -> None:
        report = service.run_batch(db_session, now=NOW)
        assert report == service.BatchReport(forecast=2, skipped=0, unavailable=0)
        sent = {p["product"]: (p, t) for p, t in forecaster.calls}
        kettle, timeout_ms = sent["product-k1"]
        assert timeout_ms == 2000
        assert kettle["last_day"] == "2026-12-08"
        assert kettle["horizon"] == 14 and kettle["lead_time_days"] == 7
        # Listed 2026-11-29 (Kathmandu) to yesterday: 10 days; sold 1 three days ago and 1
        # yesterday (the cancelled order does not count).
        assert len(kettle["history"]) == 10
        assert kettle["history"][-3:] == [1, 0, 1] and sum(kettle["history"]) == 2
        assert kettle["stock"] == 8
        assert sum(sent["product-s1"][0]["history"]) == 0

        saved = row(db_session, listed["kettle"])
        assert saved is not None
        assert saved.expected_units == 28.0
        assert saved.reorder_point == 20.0
        assert saved.order_up_to == pytest.approx(28.0 + (20.0 - 14.0))  # forecast + safety stock
        assert saved.history_end == YESTERDAY
        assert saved.model_version == "forecast-1.0.0-test"

    def test_a_second_run_replaces_the_forecast(
        self, db_session: Session, listed: dict[str, Any], forecaster: Forecaster
    ) -> None:
        service.run_batch(db_session, now=NOW)
        forecaster.reply = answer(daily=1.0, reorder_point=9.0)
        service.run_batch(db_session, now=NOW + timedelta(days=1))
        assert len(db_session.scalars(select(DemandForecast)).all()) == 2
        saved = row(db_session, listed["kettle"])
        assert saved is not None and saved.expected_units == 14.0

    def test_a_listing_from_today_waits_for_a_full_day(
        self, db_session: Session, listed: dict[str, Any], forecaster: Forecaster
    ) -> None:
        db_session.execute(
            update(Offer)
            .where(Offer.id == listed["socks"])
            .values(created_at=NOW - timedelta(hours=1))
        )
        db_session.commit()
        assert service.run_batch(db_session, now=NOW) == service.BatchReport(forecast=1, skipped=1)

    @pytest.mark.parametrize(
        ("reply", "logged"),
        [
            ({**answer(), "forecast": answer()["forecast"][:3]}, "not understood"),
            ({**answer(), "forecast": [{"date": "x", "units": -1}] * 14}, "not understood"),
            ({**answer(), "restock": {"reorder_point": 1.0}}, "not understood"),  # below demand
            ({"forecast": []}, "not understood"),
        ],
    )
    def test_an_odd_answer_keeps_the_last_forecast(
        self,
        db_session: Session,
        listed: dict[str, Any],
        forecaster: Forecaster,
        caplog: pytest.LogCaptureFixture,
        reply: dict[str, Any],
        logged: str,
    ) -> None:
        service.run_batch(db_session, now=NOW)
        forecaster.reply = reply
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            report = service.run_batch(db_session, now=NOW + timedelta(days=1))
        assert logged in caplog.text
        assert report.unavailable == 2 and report.forecast == 0
        saved = row(db_session, listed["kettle"])
        assert saved is not None and saved.computed_at == NOW  # the earlier one, untouched

    def test_when_the_forecaster_is_down_the_run_stops_and_nothing_changes(
        self,
        db_session: Session,
        listed: dict[str, Any],
        forecaster: Forecaster,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        forecaster.reply = ml.MlUnavailable("timed out")
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            report = service.run_batch(db_session, now=NOW)
        assert "Forecaster unavailable (timed out)" in caplog.text
        assert report == service.BatchReport(forecast=0, skipped=0, unavailable=2)
        assert len(forecaster.calls) == 1  # it stopped at the first failure
        assert row(db_session, listed["kettle"]) is None

    def test_without_an_ml_service_nothing_is_forecast(
        self, db_session: Session, listed: dict[str, Any]
    ) -> None:
        # Tests run with ML_SERVICE_URL empty.
        assert service.run_batch(db_session, now=NOW).unavailable == 2


class TestRestockPage:
    def test_before_any_forecast_the_last_week_is_shown_without_alerts(
        self,
        listed: dict[str, Any],
        as_user: Callable[[User], TestClient],
    ) -> None:
        body = seller_client(as_user, listed).get(f"{API}/seller/restock").json()
        assert body["alerts"] == 0 and body["last_run"] is None
        kettle = next(i for i in body["items"] if i["product_slug"] == "product-k1")
        assert kettle["forecast_units"] is None
        assert kettle["restock_needed"] is False
        assert kettle["stock"] == 8

    def test_low_stock_raises_an_alert_with_a_quantity(
        self,
        db_session: Session,
        listed: dict[str, Any],
        forecaster: Forecaster,
        as_user: Callable[[User], TestClient],
    ) -> None:
        service.run_batch(db_session, now=datetime.now(UTC))
        c = seller_client(as_user, listed)
        body = c.get(f"{API}/seller/restock").json()
        assert body["alerts"] == 2
        assert body["horizon_days"] == 14 and body["lead_time_days"] == 7
        assert body["model_version"] == "forecast-1.0.0-test"
        kettle = body["items"][0]
        assert kettle["restock_needed"] is True
        assert kettle["forecast_units"] == 28.0
        assert kettle["suggested_quantity"] == 26  # order up to 34, 8 in stock
        assert kettle["days_of_cover"] == 4.0  # 8 at 2 a day
        assert kettle["stale"] is False
        dashboard = c.get(f"{API}/seller/dashboard").json()
        assert dashboard["restock_alerts"] == 2

        # Restocking clears the alert at once: the page compares with today's stock.
        db_session.execute(update(Offer).where(Offer.id == listed["kettle"]).values(stock=40))
        db_session.commit()
        body = c.get(f"{API}/seller/restock").json()
        kettle = next(i for i in body["items"] if i["product_slug"] == "product-k1")
        assert (kettle["restock_needed"], kettle["suggested_quantity"]) == (False, 0)
        assert kettle["days_of_cover"] == 20.0

    def test_a_forecast_from_an_earlier_run_is_shown_but_raises_no_alert(
        self,
        db_session: Session,
        listed: dict[str, Any],
        forecaster: Forecaster,
        as_user: Callable[[User], TestClient],
    ) -> None:
        service.run_batch(db_session, now=datetime.now(UTC) - timedelta(days=2))
        body = seller_client(as_user, listed).get(f"{API}/seller/restock").json()
        kettle = next(i for i in body["items"] if i["product_slug"] == "product-k1")
        assert kettle["stale"] is True
        assert kettle["forecast_units"] == 28.0  # the last known value
        assert kettle["restock_needed"] is False and kettle["suggested_quantity"] == 0
        assert body["alerts"] == 0

    def test_only_sellers_and_only_their_own_listings(
        self,
        db_session: Session,
        listed: dict[str, Any],
        as_user: Callable[[User], TestClient],
    ) -> None:
        buyer = as_user(named(db_session, "Bina Buyer"))
        assert buyer.get(f"{API}/seller/restock").status_code == 403
        other = as_user(named(db_session, "Other Seller", UserRole.SELLER))
        assert other.get(f"{API}/seller/restock").json()["items"] == []
