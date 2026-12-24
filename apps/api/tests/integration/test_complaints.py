# ruff: noqa: F811 (fixtures shared from test_reviews)
"""A complaint gets a number, a last day for the answer, and the answer (R82, ADR 0047)."""

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.admin.models import AuditLog
from app.modules.catalog.service import KATHMANDU
from app.modules.complaints.models import Complaint
from app.modules.notifications.models import Notification
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, make_user
from tests.integration.test_reviews import as_user, named, shop  # noqa: F401

API = "/api/v1"
WORDS = "The rider asked me for more money than the order says."
GUEST = {"topic": "delivery", "message": WORDS, "contact": "+977 9812345678"}


def send(c: TestClient, path: str, body: dict[str, Any]) -> Any:
    signed_in = "tcn_csrf" in c.cookies
    return c.post(f"{API}{path}", json=body, headers=csrf_headers(c) if signed_in else {})


def today() -> date:
    return datetime.now(UTC).astimezone(KATHMANDU).date()


@pytest.fixture
def maya(db_session: Session) -> User:
    return named(db_session, "Maya Gurung")


@pytest.fixture
def admin(db_session: Session, as_user: Callable[[User], TestClient]) -> TestClient:
    return as_user(make_user(db_session, email="boss@example.com", role=UserRole.ADMIN))


def waiting(admin: TestClient, **params: Any) -> Any:
    r = admin.get(f"{API}/admin/complaints", params=params)
    assert r.status_code == 200, r.text
    return r.json()


class TestComplaining:
    def test_a_buyer_gets_a_number_and_the_last_day_for_the_answer(
        self, maya: User, as_user: Callable[[User], TestClient]
    ) -> None:
        c = as_user(maya)
        r = send(
            c, "/complaints", {"topic": "shop", "message": WORDS, "order_number": "CM-001001-1"}
        )

        assert r.status_code == 201, r.text
        body = r.json()
        assert body["number"].startswith("C-")
        assert body["answer_by"] == (today() + timedelta(days=15)).isoformat()
        assert body["answer"] is None
        listed = c.get(f"{API}/complaints").json()
        assert [i["number"] for i in listed] == [body["number"]]
        assert listed[0]["order_number"] == "CM-001001-1"

    def test_a_guest_finds_it_again_by_number_and_contact(self, client: TestClient) -> None:
        made = send(client, "/complaints", GUEST).json()

        for contact in ("9812345678", "९८१२३४५६७८"):
            found = send(
                client, "/complaints/lookup", {"number": made["number"], "contact": contact}
            )
            assert found.status_code == 200, found.text
            assert found.json()["message"] == WORDS

    def test_a_guest_can_leave_an_email_instead(self, client: TestClient) -> None:
        made = send(client, "/complaints", {**GUEST, "contact": " Guest@Example.com "}).json()

        found = send(
            client,
            "/complaints/lookup",
            {"number": made["number"].lower(), "contact": "guest@example.com"},
        )

        assert found.status_code == 200

    @pytest.mark.parametrize("contact", [None, "", "12345", "me@home"])
    def test_a_guest_must_be_reachable(self, client: TestClient, contact: str | None) -> None:
        r = send(client, "/complaints", {**GUEST, "contact": contact})

        assert r.status_code == 400
        assert r.json()["code"] == "contact_needed"

    def test_a_few_words_are_needed(self, client: TestClient) -> None:
        assert send(client, "/complaints", {**GUEST, "message": "   bad   "}).status_code == 422

    def test_buyers_do_not_see_what_others_wrote(
        self, client: TestClient, db_session: Session, as_user: Callable[[User], TestClient]
    ) -> None:
        send(client, "/complaints", GUEST)

        assert as_user(named(db_session, "Hari Thapa")).get(f"{API}/complaints").json() == []

    def test_a_wrong_number_and_a_wrong_contact_get_one_answer(self, client: TestClient) -> None:
        made = send(client, "/complaints", GUEST).json()

        answers = [
            send(client, "/complaints/lookup", {"number": number, "contact": contact})
            for number, contact in (
                (made["number"], "9800000009"),
                ("C-999999", GUEST["contact"]),
                ("hello", "nobody"),
            )
        ]

        assert [a.status_code for a in answers] == [404, 404, 404]
        assert len({a.json()["code"] for a in answers}) == 1

    def test_guessing_stops_after_five_wrong_answers(self, client: TestClient) -> None:
        made = send(client, "/complaints", GUEST).json()
        for n in range(5):
            body = {"number": made["number"], "contact": f"980000000{n}"}
            assert send(client, "/complaints/lookup", body).status_code == 404

        body = {"number": made["number"], "contact": GUEST["contact"]}
        assert send(client, "/complaints/lookup", body).status_code == 429

    def test_one_address_cannot_flood_the_admins(self, client: TestClient) -> None:
        codes = [send(client, "/complaints", GUEST).status_code for _ in range(6)]

        assert codes == [201] * 5 + [429]


class TestAnswering:
    def complain(self, c: TestClient) -> dict[str, Any]:
        r = send(c, "/complaints", {"topic": "shop", "message": WORDS})
        assert r.status_code == 201, r.text
        return dict(r.json())

    def test_the_oldest_day_comes_first_and_late_ones_are_marked(
        self, client: TestClient, admin: TestClient, db_session: Session
    ) -> None:
        first = send(client, "/complaints", GUEST).json()
        second = send(client, "/complaints", GUEST).json()
        late = select(Complaint.id).order_by(Complaint.number.desc()).limit(1).scalar_subquery()
        db_session.execute(
            update(Complaint)
            .where(Complaint.id == late)
            .values(answer_by=today() - timedelta(days=1))
        )
        db_session.commit()

        page = waiting(admin)

        assert [i["number"] for i in page["items"]] == [second["number"], first["number"]]
        assert [i["late"] for i in page["items"]] == [True, False]
        assert page["items"][0]["contact"] == "9812345678"
        assert admin.get(f"{API}/admin/overview").json()["complaints"] == 2

    def test_the_answer_reaches_the_buyer_and_the_audit_log(
        self,
        maya: User,
        admin: TestClient,
        as_user: Callable[[User], TestClient],
        db_session: Session,
    ) -> None:
        buyer = as_user(maya)
        made = self.complain(buyer)
        item = waiting(admin)["items"][0]
        assert (item["name"], item["contact"]) == ("Maya Gurung", maya.email)

        answer = "We talked to the shop. You get the difference back."
        r = send(admin, f"/admin/complaints/{item['id']}/answer", {"answer": answer})

        assert r.status_code == 200, r.text
        mine = buyer.get(f"{API}/complaints").json()[0]
        assert mine["answer"] == answer
        assert mine["answered_at"] is not None
        note = db_session.scalars(select(Notification).where(Notification.user_id == maya.id)).one()
        assert note.kind == "buyer.complaint_answered"
        assert note.payload["number"] == made["number"]
        entry = db_session.scalars(
            select(AuditLog).where(AuditLog.action == "complaint_answered")
        ).one()
        assert entry.details == {"number": made["number"]}
        assert waiting(admin)["items"] == []
        assert [i["number"] for i in waiting(admin, answered=True)["items"]] == [made["number"]]
        assert admin.get(f"{API}/admin/overview").json()["complaints"] == 0

    def test_it_is_answered_once(self, client: TestClient, admin: TestClient) -> None:
        send(client, "/complaints", GUEST)
        path = f"/admin/complaints/{waiting(admin)['items'][0]['id']}/answer"

        assert send(admin, path, {"answer": "We have looked into it."}).status_code == 200
        again = send(admin, path, {"answer": "Something else entirely."})

        assert again.status_code == 409
        assert again.json()["code"] == "complaint_answered"

    def test_only_admins_see_and_answer(
        self, maya: User, shop: dict[str, Any], as_user: Callable[[User], TestClient]
    ) -> None:
        for user in (maya, shop["SA"]):
            assert as_user(user).get(f"{API}/admin/complaints").status_code == 403


class TestPersonalData:
    def test_it_is_in_the_export_and_goes_with_the_account(
        self, maya: User, as_user: Callable[[User], TestClient], db_session: Session
    ) -> None:
        c = as_user(maya)
        send(c, "/complaints", {"topic": "other", "message": WORDS})

        assert [i["message"] for i in c.get(f"{API}/auth/me/export").json()["complaints"]] == [
            WORDS
        ]
        r = send(c, "/auth/me/delete", {"confirm": "DELETE", "password": DEFAULT_PASSWORD})
        assert r.status_code == 204, r.text
        assert db_session.scalars(select(Complaint)).all() == []


def test_the_help_pages_can_say_how_many_days(client: TestClient) -> None:
    assert client.get(f"{API}/site/policies").json()["complaint_answer_days"] == 15
