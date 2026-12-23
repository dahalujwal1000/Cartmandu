# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Ads (ADR 0032): slot filling, labels' data, frequency cap, click limits, budgets, admin."""

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.modules.admin.models import AuditLog
from app.modules.ads import service
from app.modules.ads.models import AdCampaign, AdCampaignProduct, AdEvent
from app.modules.catalog import season
from app.modules.catalog.models import Product
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, login, make_user
from tests.integration.test_reviews import shop  # noqa: F401

API = "/api/v1"


@pytest.fixture
def client(app: FastAPI, db_session: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def product_id(session: Session, ref: str) -> uuid.UUID:
    found = session.scalar(select(Product.id).where(Product.external_ref == ref))
    assert found is not None
    return found


def campaign(
    session: Session,
    shop: dict[str, Any],
    slot: str,
    *,
    products: tuple[str, ...] = ("K1",),
    **values: Any,
) -> AdCampaign:
    fields: dict[str, Any] = {
        "advertiser_id": shop["SA"].id,
        "slot": slot,
        "brand": "Seller A",
        "headline": "Kettles for winter",
        "cta": "Visit the store",
        "href": "/shops/seller-a",
        "audience": "Home and kitchen",
        "bid_paisa": 1_000,
        "daily_budget_paisa": 10_000,
    }
    fields.update(values)
    c = AdCampaign(**fields)
    session.add(c)
    session.flush()
    for position, ref in enumerate(products):
        session.add(
            AdCampaignProduct(
                campaign_id=c.id, product_id=product_id(session, ref), position=position
            )
        )
    session.commit()
    return c


def home(client: TestClient) -> dict[str, Any]:
    r = client.get(f"{API}/ads/home")
    assert r.status_code == 200, r.text
    return dict(r.json())


def event(client: TestClient, token: str, kind: str) -> int:
    return client.post(f"{API}/ads/events", json={"token": token, "kind": kind}).status_code


def test_empty_slots_collapse_and_a_visitor_cookie_is_set(
    client: TestClient, shop: dict[str, Any]
) -> None:
    body = home(client)
    assert body == {
        "promo": None,
        "leaderboard": [],
        "sponsored": [],
        "split_paid": None,
        "split_house": None,
        "brand_row": None,
    }
    assert client.cookies.get("tcn_vid")


def test_slots_fill_by_bid_with_house_ads_apart(
    client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    campaign(db_session, shop, "top_strip", advertiser_id=None, is_house=True, brand="Cartmandu")
    low = campaign(db_session, shop, "home_leaderboard", bid_paisa=500, headline="Low bid")
    high = campaign(db_session, shop, "home_leaderboard", bid_paisa=2_000, headline="High bid")
    campaign(db_session, shop, "home_grid_sponsored")
    body = home(client)
    assert body["promo"]["headline"] == "Kettles for winter"
    assert [c["campaign_id"] for c in body["leaderboard"]] == [str(high.id), str(low.id)]
    assert body["leaderboard"][0]["audience"] == "Home and kitchen"
    sponsored = body["sponsored"]
    assert len(sponsored) == 1 and sponsored[0]["product"]["slug"] == "product-k1"
    assert sponsored[0]["brand"] == "Seller A"


def test_a_product_in_season_is_shown_before_one_that_is_not(
    client: TestClient, db_session: Session, shop: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    fan = db_session.scalars(select(Product).where(Product.external_ref == "S1")).one()
    fan.attributes = {**fan.attributes, "type": "fan"}
    campaign(db_session, shop, "home_grid_sponsored", products=("S1", "K1"))
    for month, slug in ((6, "product-s1"), (12, "product-k1")):
        monkeypatch.setattr(season, "month_now", lambda month=month: month)
        assert home(client)["sponsored"][0]["product"]["slug"] == slug


def test_only_products_the_advertiser_sells_in_stock(
    client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    other = make_user(db_session, UserRole.SELLER)  # not the seller of K1
    campaign(db_session, shop, "home_grid_sponsored", advertiser_id=other.id)
    ended = datetime.now(UTC) - timedelta(hours=1)
    campaign(db_session, shop, "home_leaderboard", ends_at=ended)
    campaign(db_session, shop, "home_split_left", active=False)
    body = home(client)
    assert body["sponsored"] == [] and body["leaderboard"] == [] and body["split_paid"] is None


def test_frequency_cap_is_per_visitor(
    app: FastAPI, client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    campaign(db_session, shop, "home_split_left")
    token = home(client)["split_paid"]["token"]
    for _ in range(service.FREQUENCY_CAP):
        assert event(client, token, "impression") == 204
    assert home(client)["split_paid"] is None  # seen 3 times today
    with TestClient(app) as stranger:
        assert stranger.get(f"{API}/ads/home").json()["split_paid"] is not None


def test_only_the_first_click_is_billed_and_the_budget_stops_the_ad(
    app: FastAPI, client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    c = campaign(db_session, shop, "home_leaderboard", bid_paisa=1_000, daily_budget_paisa=1_500)
    token = home(client)["leaderboard"][0]["token"]
    assert event(client, token, "click") == 204
    assert event(client, token, "click") == 204  # ignored: repeat
    clicks = db_session.scalars(select(AdEvent).where(AdEvent.kind == "click")).all()
    assert [(e.billable, e.cost_paisa) for e in clicks] == [(True, 1_000)]
    with TestClient(app) as second:
        t2 = second.get(f"{API}/ads/home").json()["leaderboard"][0]["token"]
        event(second, t2, "click")  # 1,000 + 1,000 > 1,500: recorded, not billed
    billed = db_session.scalars(
        select(AdEvent.cost_paisa).where(AdEvent.campaign_id == c.id, AdEvent.kind == "click")
    ).all()
    assert sorted(billed) == [0, 1_000]
    c.daily_budget_paisa = 1_000
    db_session.commit()
    assert home(client)["leaderboard"] == []  # today's spend reached the budget


def test_forged_tokens_and_missing_cookies(
    app: FastAPI, client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    campaign(db_session, shop, "home_split_left")
    token = home(client)["split_paid"]["token"]
    forged = token[:-4] + ("0000" if not token.endswith("0000") else "1111")
    assert event(client, forged, "click") == 400
    assert event(client, f"{uuid.uuid4()}.20200101.{'0' * 32}", "click") == 400
    with TestClient(app) as no_cookie:
        assert event(no_cookie, token, "click") == 204
    assert db_session.scalars(select(AdEvent)).all() == []


def test_admin_sees_stats_and_pauses_with_an_audit_row(
    client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    c = campaign(db_session, shop, "home_leaderboard")
    event(client, home(client)["leaderboard"][0]["token"], "click")
    seller = make_user(db_session, UserRole.SELLER)
    login(client, seller)
    assert client.get(f"{API}/admin/ads").status_code == 403
    admin = make_user(db_session, UserRole.ADMIN)
    login(client, admin)
    stats = client.get(f"{API}/admin/ads").json()
    assert stats[0]["clicks"] == 1 and stats[0]["spend_paisa"] == 1_000
    r = client.post(f"{API}/admin/ads/{c.id}/pause", headers=csrf_headers(client))
    assert r.status_code == 200 and r.json()[0]["active"] is False
    assert home(client)["leaderboard"] == []
    actions = db_session.scalars(select(AuditLog.action)).all()
    assert "ad_pause" in actions
    bad = client.post(f"{API}/admin/ads/{c.id}/delete", headers=csrf_headers(client))
    assert bad.status_code == 422


def test_seed_is_safe_to_rerun(db_session: Session, shop: dict[str, Any]) -> None:
    created = service.seed_demo(db_session)
    assert created == len(service.DEMO_HOUSE)  # the demo shops are not in this database
    assert service.seed_demo(db_session) == 0
