# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Seller self-serve ads (Nepal roadmap N16, ADR 0037): sellers build campaigns within ADR
0032's rules; an admin approves them before they serve; spend is reported, never charged."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.admin.models import AuditLog
from app.modules.catalog.models import Offer
from app.modules.escrow.models import LedgerEntry
from app.modules.users.models import SellerProfile, SellerVerificationStatus, User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, shop  # noqa: F401

API = "/api/v1"
SPONSORED = {
    "slot": "home_grid_sponsored",
    "product_slugs": ["product-k1"],
    "audience": "Home and kitchen",
    "bid_paisa": 1_000,
    "daily_budget_paisa": 20_000,
}
BANNER = {
    "slot": "home_leaderboard",
    "product_slugs": ["product-k1"],
    "headline": "Kettles for the cold months",
    "sub": "Boils in four minutes.",
    "audience": "Home and kitchen",
    "bid_paisa": 1_500,
    "daily_budget_paisa": 30_000,
}


def create(c: TestClient, body: dict[str, Any]) -> Any:
    return c.post(f"{API}/seller/ads", json=body, headers=csrf_headers(c))


def review(c: TestClient, campaign_id: str, decision: str, note: str | None = None) -> Any:
    return c.post(
        f"{API}/admin/ads/{campaign_id}/review",
        json={"decision": decision, "note": note},
        headers=csrf_headers(c),
    )


@pytest.fixture
def people(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> dict[str, TestClient]:
    return {
        "seller": as_user(shop["SA"]),
        "admin": as_user(make_user(db_session, UserRole.ADMIN)),
        "visitor": as_user(make_user(db_session, UserRole.BUYER)),
    }


def test_a_new_campaign_waits_for_approval_and_never_serves_before(
    people: dict[str, TestClient], shop: dict[str, Any], db_session: Session
) -> None:
    r = create(people["seller"], BANNER)
    assert r.status_code == 201, r.text
    made = r.json()
    business = shop["SA"].seller_profile.business_name
    assert made["review_status"] == "pending"
    assert made["brand"] == business  # the label always names the seller who pays
    assert made["href"].startswith("/shops/")

    assert people["visitor"].get(f"{API}/ads/home").json()["leaderboard"] == []

    assert review(people["admin"], made["id"], "approve").status_code == 200
    shown = people["visitor"].get(f"{API}/ads/home").json()["leaderboard"]
    assert [c["campaign_id"] for c in shown] == [made["id"]]
    actions = db_session.scalars(
        select(AuditLog.action).where(AuditLog.entity_type == "ad_campaign")
    ).all()
    assert actions == ["ad_approved"]


def test_a_rejected_campaign_shows_the_reason_and_never_serves(
    people: dict[str, TestClient],
) -> None:
    made = create(people["seller"], SPONSORED).json()

    assert review(people["admin"], made["id"], "reject", "Image does not match").status_code == 200

    mine = people["seller"].get(f"{API}/seller/ads").json()
    assert mine[0]["review_status"] == "rejected"
    assert mine[0]["review_note"] == "Image does not match"
    assert people["visitor"].get(f"{API}/ads/home").json()["sponsored"] == []


def test_rejecting_needs_a_reason(people: dict[str, TestClient]) -> None:
    made = create(people["seller"], SPONSORED).json()

    assert review(people["admin"], made["id"], "reject").status_code == 422


def test_only_the_sellers_own_in_stock_products(
    people: dict[str, TestClient],
    shop: dict[str, Any],
    db_session: Session,
    as_user: Callable[[User], TestClient],
) -> None:
    other = make_user(db_session, UserRole.SELLER)
    db_session.execute(
        update(SellerProfile)
        .where(SellerProfile.user_id == other.id)
        .values(verification_status=SellerVerificationStatus.VERIFIED)
    )
    db_session.commit()
    r = create(as_user(other), SPONSORED)
    assert r.status_code == 422 and r.json()["code"] == "ad_product_not_yours"

    db_session.execute(update(Offer).where(Offer.id == shop["kettle"]).values(stock=0))
    db_session.commit()
    r = create(people["seller"], SPONSORED)
    assert r.status_code == 422 and r.json()["code"] == "ad_product_out_of_stock"


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"slot": "top_strip"}, "slot"),  # house slots are Cartmandu's own
        ({"bid_paisa": 100}, "bid_paisa"),  # below Rs. 5 a click
        ({"daily_budget_paisa": 500}, "daily_budget_paisa"),  # less than one click
        ({"slot": "home_brand_row"}, "product_slugs"),  # a shop row needs three products
        ({"slot": "home_split_left"}, "headline"),  # a banner needs a headline
    ],
)
def test_campaigns_follow_the_ad_rules(
    change: dict[str, Any], field: str, people: dict[str, TestClient]
) -> None:
    r = create(people["seller"], {**SPONSORED, **change})

    assert r.status_code == 422, r.text
    assert field in r.text


def test_only_verified_sellers_advertise(
    db_session: Session, as_user: Callable[[User], TestClient]
) -> None:
    pending = make_user(db_session, UserRole.SELLER)

    assert create(as_user(pending), SPONSORED).status_code == 403


def test_spend_is_reported_to_the_seller_and_never_charged(
    people: dict[str, TestClient], db_session: Session
) -> None:
    made = create(people["seller"], SPONSORED).json()
    review(people["admin"], made["id"], "approve")
    ledger_before = db_session.scalar(select(func.count()).select_from(LedgerEntry))
    visitor = people["visitor"]
    (card,) = visitor.get(f"{API}/ads/home").json()["sponsored"]

    r = visitor.post(f"{API}/ads/events", json={"token": card["token"], "kind": "click"})
    assert r.status_code == 204

    (mine,) = people["seller"].get(f"{API}/seller/ads").json()
    assert mine["billable_clicks"] == 1 and mine["spend_paisa"] == 1_000
    assert db_session.scalar(select(func.count()).select_from(LedgerEntry)) == ledger_before


def test_sellers_pause_only_their_own_campaigns(
    people: dict[str, TestClient], db_session: Session, as_user: Callable[[User], TestClient]
) -> None:
    made = create(people["seller"], SPONSORED).json()
    review(people["admin"], made["id"], "approve")
    stranger = as_user(make_user(db_session, UserRole.SELLER))

    r = stranger.post(f"{API}/seller/ads/{made['id']}/pause", headers=csrf_headers(stranger))
    assert r.status_code == 404
    seller = people["seller"]
    r = seller.post(f"{API}/seller/ads/{made['id']}/pause", headers=csrf_headers(seller))
    assert r.status_code == 200 and r.json()["active"] is False
    assert people["visitor"].get(f"{API}/ads/home").json()["sponsored"] == []
    assert stranger.get(f"{API}/seller/ads").json() == []
