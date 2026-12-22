# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Product questions and answers (M7)."""

from collections.abc import Callable
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.admin.models import AuditLog
from app.modules.notifications.models import Notification
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, named, shop  # noqa: F401

API = "/api/v1"
KETTLE = "product-k1"


def ask(c: TestClient, body: str = "Does it switch off by itself?", slug: str = KETTLE) -> Any:
    return c.post(f"{API}/products/{slug}/questions", json={"body": body}, headers=csrf_headers(c))


def answer(c: TestClient, question_id: str, body: str = "Yes, when it boils.") -> Any:
    return c.post(
        f"{API}/questions/{question_id}/answers", json={"body": body}, headers=csrf_headers(c)
    )


def kinds(session: Session, user: User) -> list[str]:
    return list(session.scalars(select(Notification.kind).where(Notification.user_id == user.id)))


class TestQuestions:
    def test_ask_answer_and_show(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        client: TestClient,
    ) -> None:
        buyer = named(db_session, "Maya Gurung")
        r = ask(as_user(buyer))
        assert r.status_code == 201, r.text
        question = r.json()
        assert question["asker_name"] == "Maya G."
        assert kinds(db_session, shop["SA"]) == ["seller.new_question"]

        seller = as_user(shop["SA"])
        r = answer(seller, question["id"])
        assert r.status_code == 201, r.text
        assert r.json()["answers"][0]["author_name"] == shop["SA"].seller_profile.business_name
        assert kinds(db_session, buyer) == ["buyer.question_answered"]
        assert answer(seller, question["id"], "And again").json()["code"] == "already_answered"

        admin = as_user(make_user(db_session, UserRole.ADMIN))
        r = answer(admin, question["id"], "Cartmandu checked: it has auto shut-off.")
        assert [a["author_name"] for a in r.json()["answers"]][-1] == "Cartmandu"

        page = client.get(f"{API}/products/{KETTLE}/questions").json()
        assert page["total"] == 1 and len(page["items"][0]["answers"]) == 2

    def test_who_may_ask_and_answer(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = as_user(named(db_session, "Maya Gurung"))
        question = ask(buyer).json()
        assert answer(buyer, question["id"]).status_code == 403
        stranger = as_user(make_user(db_session, UserRole.SELLER))
        assert answer(stranger, question["id"]).json()["code"] == "not_your_product"
        assert ask(as_user(shop["SA"])).status_code == 403  # sellers do not ask
        assert ask(buyer, "Hi").status_code == 422
        assert ask(buyer, "x" * 501).status_code == 422
        assert ask(buyer, slug="no-such-product").status_code == 404

    def test_five_questions_an_hour(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = as_user(named(db_session, "Maya Gurung"))
        for n in range(5):
            assert ask(buyer, f"Question number {n}?").status_code == 201
        assert ask(buyer, "One too many?").status_code == 429

    def test_seller_tab_lists_unanswered_first(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        buyer = as_user(named(db_session, "Maya Gurung"))
        first = ask(buyer, "Is the handle hot?").json()
        ask(buyer, "Is it two litres?", slug="product-s1")
        seller = as_user(shop["SA"])

        def waiting() -> int:
            return int(seller.get(f"{API}/seller/dashboard").json()["unanswered_questions"])

        assert waiting() == 2
        answer(seller, first["id"])
        assert waiting() == 1
        items = seller.get(f"{API}/seller/questions").json()["items"]
        assert [(i["body"], i["answered_by_me"]) for i in items] == [
            ("Is it two litres?", False),
            ("Is the handle hot?", True),
        ]
        assert items[1]["product_slug"] == KETTLE


class TestHiding:
    def test_admin_hides_with_an_audit_row(
        self,
        db_session: Session,
        shop: dict[str, Any],
        as_user: Callable[[User], TestClient],
        client: TestClient,
    ) -> None:
        question = ask(as_user(named(db_session, "Maya Gurung"))).json()
        reply = answer(as_user(shop["SA"]), question["id"]).json()["answers"][0]
        admin = as_user(make_user(db_session, UserRole.ADMIN))

        url = f"{API}/admin/answers/{reply['id']}/hide"
        assert admin.post(url, json={}, headers=csrf_headers(admin)).status_code == 422
        r = admin.post(url, json={"reason": "Phone number in answer"}, headers=csrf_headers(admin))
        assert r.status_code == 204
        assert client.get(f"{API}/products/{KETTLE}/questions").json()["items"][0]["answers"] == []

        url = f"{API}/admin/questions/{question['id']}/hide"
        admin.post(url, json={"reason": "Spam"}, headers=csrf_headers(admin))
        assert client.get(f"{API}/products/{KETTLE}/questions").json()["total"] == 0
        actions = list(db_session.scalars(select(AuditLog.action).order_by(AuditLog.created_at)))
        assert actions[-2:] == ["answer_hide", "question_hide"]
        seller = as_user(shop["SA"])
        assert answer(seller, question["id"]).status_code == 404

    def test_only_admins_hide(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        question = ask(as_user(named(db_session, "Maya Gurung"))).json()
        seller = as_user(shop["SA"])
        url = f"{API}/admin/questions/{question['id']}/hide"
        assert (
            seller.post(url, json={"reason": "Mine"}, headers=csrf_headers(seller)).status_code
            == 403
        )
