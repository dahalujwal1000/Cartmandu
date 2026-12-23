# ruff: noqa: F811 (fixtures shared from test_returns)
"""Proof, the shop's side, and the day a shop has to answer by (ADR 0042)."""

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.escrow.deadlines import day_of
from app.modules.escrow.service import Order, OrderStatus
from app.modules.media import evidence
from app.modules.media import service as media_service
from app.modules.media.models import MediaFile
from app.modules.notifications.models import Notification
from app.modules.orders.models import OrderIssue
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, login, make_user
from tests.integration.test_media import photo
from tests.integration.test_orders import (  # noqa: F401 (fixtures)
    add,
    headers,
    mock_payments,
    offers,
    place,
)
from tests.integration.test_returns import (  # noqa: F401 (fixtures)
    SELLER_PASSWORD,
    admin_client,
    ask,
    decide,
    deliver,
    delivered,
    returned,
    seller_client,
    signed_in,
)

API = "/api/v1"
S = OrderStatus
DAMAGED = {"reason": "damaged", "details": "The sole is torn off"}


@pytest.fixture(autouse=True)
def media_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(media_service, "root", lambda: tmp_path)
    return tmp_path


def send_photo(c: TestClient, order_id: uuid.UUID, *, side: str = "") -> Any:
    return c.post(
        f"{API}{side}/orders/{order_id}/photos",
        content=photo(),
        headers={**headers(c), "Content-Type": "image/jpeg"},
    )


def photo_id(c: TestClient, order_id: uuid.UUID, *, side: str = "") -> str:
    r = send_photo(c, order_id, side=side)
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


def issue_of(c: TestClient, order_id: uuid.UUID) -> dict[str, Any]:
    issue: dict[str, Any] = c.get(f"{API}/orders/{order_id}").json()["issues"][-1]
    return issue


def queue(c: TestClient, path: str) -> dict[str, Any]:
    item: dict[str, Any] = c.get(f"{API}{path}").json()["items"][0]
    return item


def answer(c: TestClient, order_id: uuid.UUID, body: dict[str, Any]) -> Any:
    return c.post(f"{API}/seller/disputes/{order_id}/answer", json=body, headers=csrf_headers(c))


def days_ago(session: Session, order_id: uuid.UUID, column: str, days: int) -> datetime:
    moment = datetime.now(UTC) - timedelta(days=days)
    session.execute(
        update(OrderIssue).where(OrderIssue.order_id == order_id).values({column: moment})
    )
    session.commit()
    return moment


class TestProof:
    def test_the_buyers_photos_reach_the_shop_and_cartmandu(
        self,
        client: TestClient,
        seller_client: TestClient,
        admin_client: TestClient,
        delivered: uuid.UUID,
    ) -> None:
        first, second = photo_id(client, delivered), photo_id(client, delivered)

        r = ask(client, delivered, "return", {**DAMAGED, "photo_ids": [first, second]})

        assert r.status_code == 200, r.text
        seen = [
            issue_of(client, delivered),
            queue(seller_client, "/seller/returns")["issue"],
            queue(admin_client, "/admin/returns")["issue"],
        ]
        for issue in seen:
            assert len(issue["photos"]) == 2
            assert first in issue["photos"][0]["url"]
            opened = client.get(issue["photos"][0]["thumb"])
            assert (opened.status_code, opened.headers["content-type"]) == (200, "image/webp")
            assert "private" in opened.headers["cache-control"]

    def test_a_link_opens_one_photo_and_not_for_ever(
        self, client: TestClient, delivered: uuid.UUID
    ) -> None:
        sent = send_photo(client, delivered).json()
        other = send_photo(client, delivered).json()
        link = urlsplit(sent["thumb"])
        until = int(parse_qs(link.query)["until"][0])

        assert client.get(sent["thumb"]).status_code == 200
        assert client.get(link.path).status_code == 404  # without a signature
        assert client.get(f"{urlsplit(other['thumb']).path}?{link.query}").status_code == 404
        later = link.query.replace(str(until), str(until + 3600))
        assert client.get(f"{link.path}?{later}").status_code == 404

        two_hours_on = datetime.now(UTC) + timedelta(hours=2, minutes=1)
        media_id = uuid.UUID(sent["id"])
        signature = parse_qs(link.query)["sig"][0]
        with pytest.raises(media_service.MediaNotFoundError):
            evidence.open_link(media_id, 640, until, signature, now=two_hours_on)

    def test_proof_is_not_a_public_photo(self, client: TestClient, delivered: uuid.UUID) -> None:
        media_id = photo_id(client, delivered)

        assert client.get(f"{API}/media/{media_id}/640.webp").status_code == 404

    def test_a_guest_can_send_photos_of_the_order_they_placed(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add(client, offers["O1"])
        order_id = uuid.UUID(place(client).json()["orders"][0]["id"])
        deliver(db_session, order_id)
        media_id = photo_id(client, order_id)

        r = ask(client, order_id, "problem", {**DAMAGED, "photo_ids": [media_id]})

        assert r.status_code == 200, r.text
        assert len(issue_of(client, order_id)["photos"]) == 1

    def test_only_the_people_of_an_order_can_add_photos_to_it(
        self, app: Any, client: TestClient, db_session: Session, returned: uuid.UUID
    ) -> None:
        with signed_in(app, make_user(db_session), "correct-horse-battery") as stranger:
            assert send_photo(stranger, returned).status_code == 404

    def test_photos_are_only_taken_when_there_is_something_to_prove(
        self, client: TestClient, offers: dict[str, uuid.UUID], db_session: Session
    ) -> None:
        login(client, make_user(db_session))
        add(client, offers["O1"])
        order_id = uuid.UUID(place(client).json()["orders"][0]["id"])

        r = send_photo(client, order_id)

        assert (r.status_code, r.json()["code"]) == (409, "no_photos_needed")

    def test_another_persons_photo_is_not_found_and_nothing_is_sent(
        self, client: TestClient, db_session: Session, delivered: uuid.UUID
    ) -> None:
        media_id = photo_id(client, delivered)
        someone = make_user(db_session)
        db_session.execute(
            update(MediaFile).where(MediaFile.id == uuid.UUID(media_id)).values(owner_id=someone.id)
        )
        db_session.commit()

        r = ask(client, delivered, "return", {**DAMAGED, "photo_ids": [media_id]})

        assert (r.status_code, r.json()["code"]) == (404, "media_not_found")
        order = db_session.get(Order, delivered)
        assert order is not None
        db_session.refresh(order)
        assert order.status is S.COMPLETED

    def test_three_photos_at_most(self, client: TestClient, delivered: uuid.UUID) -> None:
        ids = [str(uuid.uuid4()) for _ in range(4)]

        r = ask(client, delivered, "return", {**DAMAGED, "photo_ids": ids})

        assert r.status_code == 422

    def test_unused_photos_go_after_a_day_and_proof_stays(
        self, client: TestClient, db_session: Session, delivered: uuid.UUID, media_root: Path
    ) -> None:
        used, unused = photo_id(client, delivered), photo_id(client, delivered)
        ask(client, delivered, "return", {**DAMAGED, "photo_ids": [used]})

        media_service.sweep(db_session, now=datetime.now(UTC) + timedelta(hours=25))

        assert db_session.scalars(select(MediaFile.id)).all() == [uuid.UUID(used)]
        left = {p.parent.name for p in media_root.rglob("*.webp")}
        assert left == {used}
        assert unused not in left


class TestTheShopAnswersAReturn:
    def test_the_buyer_reads_by_when_the_shop_answers(
        self, client: TestClient, returned: uuid.UUID
    ) -> None:
        issue = issue_of(client, returned)

        asked = datetime.fromisoformat(issue["created_at"])
        assert issue["answer_by"] == (day_of(asked) + timedelta(days=3)).isoformat()
        assert issue["late"] is False
        assert issue["accepted_at"] is None

    def test_a_shop_that_does_not_answer_is_late(
        self,
        client: TestClient,
        admin_client: TestClient,
        db_session: Session,
        returned: uuid.UUID,
    ) -> None:
        days_ago(db_session, returned, "created_at", 4)

        assert issue_of(client, returned)["late"] is True
        assert queue(admin_client, "/admin/returns")["issue"]["late"] is True

    def test_accepting_says_how_the_item_goes_back_and_gives_a_new_day(
        self,
        client: TestClient,
        seller_client: TestClient,
        db_session: Session,
        returned: uuid.UUID,
    ) -> None:
        note = "Our rider picks it up on Friday between 10 and 12."

        r = decide(seller_client, returned, {"decision": "accept", "note": note})

        assert r.status_code == 200, r.text
        order = client.get(f"{API}/orders/{returned}").json()
        issue = order["issues"][0]
        accepted = datetime.fromisoformat(issue["accepted_at"])
        assert order["status"] == "RETURN_REQUESTED"  # the money moves when the item is back
        assert issue["accept_note"] == note
        assert issue["answer_by"] == (day_of(accepted) + timedelta(days=7)).isoformat()
        kinds = db_session.scalars(
            select(Notification.kind).where(Notification.order_id == returned)
        ).all()
        assert kinds.count("buyer.return_accepted") == 1

    def test_accepting_needs_to_say_how(
        self, seller_client: TestClient, returned: uuid.UUID
    ) -> None:
        r = decide(seller_client, returned, {"decision": "accept", "note": "  "})

        assert r.status_code == 422

    def test_accepting_twice_changes_nothing(
        self,
        client: TestClient,
        seller_client: TestClient,
        db_session: Session,
        returned: uuid.UUID,
    ) -> None:
        decide(seller_client, returned, {"decision": "accept", "note": "Friday morning"})
        before = issue_of(client, returned)

        r = decide(seller_client, returned, {"decision": "accept", "note": "Something else"})

        assert r.status_code == 200, r.text
        after = issue_of(client, returned)
        assert (after["accepted_at"], after["accept_note"]) == (
            before["accepted_at"],
            "Friday morning",
        )
        kinds = db_session.scalars(
            select(Notification.kind).where(Notification.order_id == returned)
        ).all()
        assert kinds.count("buyer.return_accepted") == 1

    def test_an_accepted_return_cannot_be_refused_but_can_be_refunded(
        self, client: TestClient, seller_client: TestClient, returned: uuid.UUID
    ) -> None:
        decide(seller_client, returned, {"decision": "accept", "note": "Friday morning"})

        refused = decide(
            seller_client, returned, {"decision": "reject", "note": "I changed my mind"}
        )
        assert (refused.status_code, refused.json()["code"]) == (409, "return_accepted")

        assert decide(seller_client, returned, {"decision": "refund"}).status_code == 200
        order = client.get(f"{API}/orders/{returned}").json()
        assert order["status"] == "REFUNDED"
        assert order["issues"][0]["answer_by"] is None

    def test_an_accepted_return_can_still_go_to_cartmandu(
        self, client: TestClient, seller_client: TestClient, returned: uuid.UUID
    ) -> None:
        decide(seller_client, returned, {"decision": "accept", "note": "Friday morning"})

        r = decide(seller_client, returned, {"decision": "escalate", "note": "Another shoe came"})

        assert r.status_code == 200, r.text
        assert issue_of(client, returned)["answer_by"] is None

    def test_a_shop_that_accepted_and_does_not_refund_is_late(
        self,
        client: TestClient,
        seller_client: TestClient,
        db_session: Session,
        returned: uuid.UUID,
    ) -> None:
        decide(seller_client, returned, {"decision": "accept", "note": "Friday morning"})
        days_ago(db_session, returned, "accepted_at", 8)

        assert issue_of(client, returned)["late"] is True


class TestTheShopTellsItsSide:
    WORDS = "The parcel left here undamaged, see the photo of the packing."

    @pytest.fixture
    def disputed(self, client: TestClient, delivered: uuid.UUID) -> uuid.UUID:
        r = ask(client, delivered, "problem", DAMAGED)
        assert r.status_code == 200, r.text
        return delivered

    def test_cartmandu_and_the_buyer_read_the_shops_side(
        self,
        client: TestClient,
        seller_client: TestClient,
        admin_client: TestClient,
        disputed: uuid.UUID,
    ) -> None:
        media_id = photo_id(seller_client, disputed, side="/seller")

        r = answer(seller_client, disputed, {"text": self.WORDS, "photo_ids": [media_id]})

        assert r.status_code == 200, r.text
        assert r.json()["issue"]["answer"]["text"] == self.WORDS
        for issue in (
            issue_of(client, disputed),
            queue(admin_client, "/admin/disputes")["issue"],
        ):
            assert issue["answer"]["text"] == self.WORDS
            assert client.get(issue["answer"]["photos"][0]["url"]).status_code == 200

    def test_once_only(
        self, client: TestClient, seller_client: TestClient, disputed: uuid.UUID
    ) -> None:
        assert answer(seller_client, disputed, {"text": self.WORDS}).status_code == 200

        again = answer(seller_client, disputed, {"text": "And another thing about this buyer"})

        assert (again.status_code, again.json()["code"]) == (409, "already_answered")
        assert issue_of(client, disputed)["answer"]["text"] == self.WORDS

    def test_only_while_cartmandu_decides(
        self, seller_client: TestClient, returned: uuid.UUID
    ) -> None:
        r = answer(seller_client, returned, {"text": self.WORDS})

        assert (r.status_code, r.json()["code"]) == (409, "not_in_dispute")
        assert send_photo(seller_client, returned, side="/seller").status_code == 409

    def test_it_needs_words(self, seller_client: TestClient, disputed: uuid.UUID) -> None:
        assert answer(seller_client, disputed, {"text": "   no    "}).status_code == 422

    def test_another_shop_does_not_find_it(
        self, app: Any, db_session: Session, disputed: uuid.UUID
    ) -> None:
        with signed_in(
            app, make_user(db_session, UserRole.SELLER), "correct-horse-battery"
        ) as other:
            assert answer(other, disputed, {"text": self.WORDS}).status_code == 404
            assert send_photo(other, disputed, side="/seller").status_code == 404
