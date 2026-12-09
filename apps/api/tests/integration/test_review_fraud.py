"""Fake-review checks (ADR 0019): published first, checked in the background, held for an admin."""

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import ml
from app.modules.admin.models import AuditLog
from app.modules.reviews import fraud
from app.modules.reviews.models import Review, ReviewStatus
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers
from tests.integration.test_reviews import API, GOOD, SLUG, as_user, buy, named, shop, write

__all__ = ["as_user", "shop"]  # fixtures used here
NOW = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
LOGGER = "app.modules.reviews.fraud"


class Detector:
    """Stands in for the ML service: records what it was asked and gives a set answer."""

    def __init__(self) -> None:
        self.answer: dict[str, Any] | Exception = verdict(False)
        self.calls: list[tuple[dict[str, Any], int]] = []

    def __call__(self, path: str, payload: dict[str, Any], *, timeout_ms: int) -> dict[str, Any]:
        assert path == "/v1/review-fraud"
        self.calls.append((payload, timeout_ms))
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def verdict(flagged: bool, *codes: str, score: float | None = None) -> dict[str, Any]:
    return {
        "score": score if score is not None else (0.97 if flagged else 0.02),
        "flagged": flagged,
        "flags": [{"code": c, "text": c} for c in codes],
        "model_version": "review_fraud-1.0.0-test",
    }


@pytest.fixture
def detector(monkeypatch: pytest.MonkeyPatch) -> Detector:
    fake = Detector()
    monkeypatch.setattr(ml, "post_json", fake)
    return fake


@pytest.fixture
def reviewed(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> tuple[TestClient, User]:
    buyer = named(db_session, "Maya Gurung")
    buy(db_session, shop, buyer)
    c = as_user(buyer)
    assert write(c).status_code == 201
    return c, buyer


def review_of(session: Session, buyer: User) -> Review:
    session.expire_all()
    found = session.scalar(select(Review).where(Review.buyer_id == buyer.id))
    assert found is not None
    return found


def listed(c: TestClient) -> list[str]:
    return [r["body"] for r in c.get(f"{API}/products/{SLUG}/reviews").json()["items"]]


class TestTheCheck:
    def test_a_review_is_listed_before_it_is_checked(
        self, reviewed: tuple[TestClient, User], db_session: Session, detector: Detector
    ) -> None:
        c, buyer = reviewed
        assert listed(c) == [GOOD["body"]]  # published at once: the check never blocks
        assert detector.calls == []
        review = review_of(db_session, buyer)
        assert review.fraud_checked_at is None
        assert review.seller_id is not None  # remembered from the completed order

    def test_what_the_detector_is_told(
        self,
        reviewed: tuple[TestClient, User],
        db_session: Session,
        shop: dict[str, Any],
        detector: Detector,
    ) -> None:
        c, buyer = reviewed
        review = review_of(db_session, buyer)
        # An earlier review of the same seller's socks, posted two hours before, and an account
        # made three days before the kettle review.
        assert (
            write(c, {**GOOD, "body": "Warm socks, good for winter."}, "product-s1").status_code
            == 403
        )
        buy(db_session, shop, buyer, item="socks")
        assert (
            write(c, {**GOOD, "body": "Warm socks, good for winter."}, "product-s1").status_code
            == 201
        )
        socks = db_session.scalar(select(Review).where(Review.body.like("Warm socks%")))
        assert socks is not None
        db_session.execute(
            update(Review)
            .where(Review.id == socks.id)
            .values(created_at=review.created_at - timedelta(hours=2))
        )
        db_session.execute(
            update(User)
            .where(User.id == buyer.id)
            .values(created_at=review.created_at - timedelta(days=3))
        )
        db_session.commit()

        report = fraud.check_pending(db_session, now=NOW)
        assert report == fraud.CheckReport(checked=2, held=0, unavailable=0)
        sent = {p["text"]: (p, t) for p, t in detector.calls}
        payload, timeout_ms = sent[f"{GOOD['title']}. {GOOD['body']}"]
        assert timeout_ms == 2000
        assert payload["rating"] == 5
        assert payload["account_age_days"] == pytest.approx(3.0, abs=0.01)
        assert payload["reviews_last_24h"] == 1
        assert payload["reviewer_reviews_before"] == 1
        assert payload["reviewer_reviews_same_seller"] == 1
        assert payload["recent_texts"] == [f"{GOOD['title']}. Warm socks, good for winter."]
        assert payload["product_rating_count"] == 0  # nobody else reviewed the kettle earlier
        assert payload["product_rating_mean"] is None
        assert payload["days_since_delivery"] is None  # the test order has no delivery time
        checked = review_of(db_session, buyer)
        assert checked.fraud_score == 0.02
        assert checked.fraud_model == "review_fraud-1.0.0-test"
        assert checked.status is ReviewStatus.PUBLISHED
        assert fraud.check_pending(db_session, now=NOW) == fraud.CheckReport()  # nothing left

    def test_a_flagged_review_is_held_and_its_author_told(
        self, reviewed: tuple[TestClient, User], db_session: Session, detector: Detector
    ) -> None:
        c, buyer = reviewed
        detector.answer = verdict(True, "new_account", "duplicate_text", "made_up_code")
        assert fraud.check_pending(db_session, now=NOW).held == 1
        review = review_of(db_session, buyer)
        assert review.status is ReviewStatus.HELD
        assert review.fraud_flags == ["new_account", "duplicate_text"]  # unknown codes dropped
        assert listed(c) == []
        summary = c.get(f"{API}/products/{SLUG}/reviews").json()["summary"]
        assert summary["count"] == 0
        mine = c.get(f"{API}/products/{SLUG}/reviews/mine").json()["review"]
        assert mine["status"] == "held"

    @pytest.mark.parametrize(
        ("answer", "logged"),
        [
            (ml.MlUnavailable("timed out"), "Review check unavailable (timed out)"),
            ({"score": 2, "flagged": True, "flags": [], "model_version": "v"}, "not understood"),
            ({"score": 0.5, "flagged": "yes", "flags": [], "model_version": "v"}, "not understood"),
            ({"flagged": True}, "not understood"),
        ],
    )
    def test_without_an_answer_the_review_stays_published_and_waits(
        self,
        reviewed: tuple[TestClient, User],
        db_session: Session,
        detector: Detector,
        caplog: pytest.LogCaptureFixture,
        answer: Any,
        logged: str,
    ) -> None:
        c, buyer = reviewed
        detector.answer = answer
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            report = fraud.check_pending(db_session, now=NOW)
        assert logged in caplog.text
        assert report == fraud.CheckReport(checked=0, held=0, unavailable=1)
        review = review_of(db_session, buyer)
        assert review.status is ReviewStatus.PUBLISHED
        assert review.fraud_checked_at is None
        assert review.fraud_attempts == 1
        assert listed(c) == [GOOD["body"]]

        detector.answer = verdict(False)  # the service is back: the next round checks it
        assert fraud.check_pending(db_session, now=NOW).checked == 1

    def test_without_an_ml_service_reviews_stay_published(
        self, reviewed: tuple[TestClient, User], db_session: Session
    ) -> None:
        # Tests run with ML_SERVICE_URL empty.
        assert fraud.check_pending(db_session, now=NOW).unavailable == 1
        assert review_of(db_session, reviewed[1]).status is ReviewStatus.PUBLISHED

    def test_an_edit_is_checked_again(
        self, reviewed: tuple[TestClient, User], db_session: Session, detector: Detector
    ) -> None:
        c, buyer = reviewed
        detector.answer = verdict(True, "wording_like_fakes")
        fraud.check_pending(db_session, now=NOW)
        review = review_of(db_session, buyer)
        assert review.status is ReviewStatus.HELD

        r = c.patch(
            f"{API}/reviews/{review.id}",
            json={"body": "Boils a litre in four minutes; the lid is a bit stiff."},
            headers=csrf_headers(c),
        )
        assert r.status_code == 200
        assert review_of(db_session, buyer).fraud_checked_at is None
        detector.answer = verdict(False)
        fraud.check_pending(db_session, now=NOW)
        assert review_of(db_session, buyer).status is ReviewStatus.PUBLISHED  # the edit cleared it


class TestAdminDecision:
    @pytest.fixture
    def held(
        self, reviewed: tuple[TestClient, User], db_session: Session, detector: Detector
    ) -> Review:
        detector.answer = verdict(True, "burst_posting", score=0.91)
        fraud.check_pending(db_session, now=NOW)
        return review_of(db_session, reviewed[1])

    def test_the_queue(
        self, held: Review, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        admin = as_user(named(db_session, "Ada Admin", UserRole.ADMIN))
        page = admin.get(f"{API}/admin/reviews").json()
        assert page["total"] == 1
        [item] = page["items"]
        assert item["id"] == str(held.id)
        assert item["product_slug"] == SLUG
        assert item["product_name"] == "Kettle"
        assert item["author_name"] == "Maya G."
        assert item["flags"] == ["burst_posting"]
        assert item["fraud_score"] == 0.91
        assert admin.get(f"{API}/admin/overview").json()["held_reviews"] == 1

    @pytest.mark.parametrize(
        ("decision", "status"), [("publish", "published"), ("remove", "hidden")]
    )
    def test_publish_or_remove_is_recorded(
        self,
        held: Review,
        db_session: Session,
        as_user: Callable[[User], TestClient],
        reviewed: tuple[TestClient, User],
        decision: str,
        status: str,
    ) -> None:
        admin = as_user(named(db_session, "Ada Admin", UserRole.ADMIN))
        r = admin.post(
            f"{API}/admin/reviews/{held.id}/decision",
            json={"decision": decision, "reason": "  checked   the order history "},
            headers=csrf_headers(admin),
        )
        assert r.status_code == 200, r.text
        assert r.json() == {"id": str(held.id), "status": status}
        assert listed(reviewed[0]) == ([GOOD["body"]] if decision == "publish" else [])
        entry = db_session.scalar(select(AuditLog).where(AuditLog.entity_id == held.id))
        assert entry is not None
        assert entry.action == f"review_{decision}"
        assert entry.details["reason"] == "checked the order history"
        assert entry.details["flags"] == ["burst_posting"]
        log = admin.get(f"{API}/admin/audit-log", params={"entity_type": "review"}).json()
        assert [(e["action"], e["label"]) for e in log["items"]] == [
            (f"review_{decision}", "Kettle")
        ]

        again = admin.post(
            f"{API}/admin/reviews/{held.id}/decision",
            json={"decision": "publish"},
            headers=csrf_headers(admin),
        )
        assert again.status_code == 409
        assert again.json()["code"] == "review_not_held"

    def test_removing_needs_a_reason(
        self, held: Review, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        admin = as_user(named(db_session, "Ada Admin", UserRole.ADMIN))
        r = admin.post(
            f"{API}/admin/reviews/{held.id}/decision",
            json={"decision": "remove", "reason": "   "},
            headers=csrf_headers(admin),
        )
        assert r.status_code == 400
        assert r.json()["code"] == "reason_required"
        db_session.expire_all()
        assert db_session.get(Review, held.id).status is ReviewStatus.HELD  # type: ignore[union-attr]

    def test_only_admins(
        self, held: Review, db_session: Session, reviewed: tuple[TestClient, User]
    ) -> None:
        c, _ = reviewed  # the buyer
        assert c.get(f"{API}/admin/reviews").status_code == 403
        r = c.post(
            f"{API}/admin/reviews/{held.id}/decision",
            json={"decision": "publish"},
            headers=csrf_headers(c),
        )
        assert r.status_code == 403
