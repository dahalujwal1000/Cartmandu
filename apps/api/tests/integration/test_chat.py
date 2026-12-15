# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Chat with the seller (Nepal roadmap N14, ADR 0036)."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.admin.models import AuditLog
from app.modules.chat.masking import mask
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user, buy, named, shop  # noqa: F401

API = "/api/v1"
KETTLE = "product-k1"


def start(c: TestClient, body: dict[str, Any]) -> Any:
    return c.post(f"{API}/chat/threads", json=body, headers=csrf_headers(c))


def send(c: TestClient, thread_id: str, body: str) -> Any:
    return c.post(
        f"{API}/chat/threads/{thread_id}/messages", json={"body": body}, headers=csrf_headers(c)
    )


def report(c: TestClient, message_id: str, reason: str = "Asked me to pay outside") -> Any:
    return c.post(
        f"{API}/chat/messages/{message_id}/report", json={"reason": reason}, headers=csrf_headers(c)
    )


@pytest.fixture
def talk(
    db_session: Session, shop: dict[str, Any], as_user: Callable[[User], TestClient]
) -> dict[str, Any]:
    maya = named(db_session, "Maya Gurung")
    buyer = as_user(maya)
    r = start(buyer, {"seller_id": str(shop["SA"].id), "product_slug": KETTLE})
    assert r.status_code == 200, r.text
    return {"buyer": buyer, "seller": as_user(shop["SA"]), "thread": r.json(), "maya": maya}


@pytest.mark.parametrize(
    ("text", "shown"),
    [
        ("Call 9841234567 please", "Call [phone hidden] please"),
        ("call +977-984-123-4567", "call [phone hidden]"),
        ("मेरो नम्बर ९८४१२३४५६७ हो", "मेरो नम्बर [phone hidden] हो"),
        ("landline 01-4412345", "landline [phone hidden]"),
        ("mail a@b.com now", "mail [email hidden] now"),
        (
            "see https://shop.example.com/x?y=1 or www.cheap.np",
            "see [link hidden] or [link hidden]",
        ),
        ("order on myshop.com.np", "order on [link hidden]"),
        (
            "It costs Rs. 2,500 and weighs 1.5 kg; size 42",
            "It costs Rs. 2,500 and weighs 1.5 kg; size 42",
        ),
    ],
)
def test_contact_details_and_links_are_masked(text: str, shown: str) -> None:
    assert mask(text).text == shown


def test_messages_arrive_masked_and_both_sides_see_the_thread(talk: dict[str, Any]) -> None:
    buyer, seller, thread = talk["buyer"], talk["seller"], talk["thread"]

    r = send(buyer, thread["id"], "Is it 220V? My number is 9841234567, a@b.com")
    assert r.status_code == 201, r.text
    assert r.json()["body"] == "Is it 220V? My number is [phone hidden], [email hidden]"
    assert r.json()["masked"] is True

    listed = seller.get(f"{API}/chat/threads").json()
    assert listed["unread_total"] == 1
    (row,) = listed["items"]
    assert row["other_name"] == "Maya G." and row["product_name"] == "Kettle"
    assert send(seller, thread["id"], "Yes, 220V.").status_code == 201  # replying reads it
    assert seller.get(f"{API}/chat/threads").json()["unread_total"] == 0
    assert buyer.get(f"{API}/chat/threads").json()["unread_total"] == 1

    detail = buyer.get(f"{API}/chat/threads/{thread['id']}").json()
    assert [(m["mine"], m["body"]) for m in detail["messages"]] == [
        (True, "Is it 220V? My number is [phone hidden], [email hidden]"),
        (False, "Yes, 220V."),
    ]
    assert detail["thread"]["other_name"] == talk["thread"]["other_name"]
    assert buyer.get(f"{API}/chat/threads").json()["unread_total"] == 0


def test_starting_again_reuses_the_thread(talk: dict[str, Any], shop: dict[str, Any]) -> None:
    again = start(talk["buyer"], {"seller_id": str(shop["SA"].id), "product_slug": KETTLE})

    assert again.json()["id"] == talk["thread"]["id"]


def test_only_the_two_parties_read_or_write(
    db_session: Session, talk: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    thread = talk["thread"]["id"]
    stranger = as_user(named(db_session, "Hari Thapa"))
    other_seller = as_user(make_user(db_session, UserRole.SELLER))

    for c in (stranger, other_seller):
        assert c.get(f"{API}/chat/threads/{thread}").status_code == 404
        assert send(c, thread, "hello").status_code == 404
        assert c.get(f"{API}/chat/threads").json()["items"] == []


def test_a_thread_about_an_order_must_be_the_buyers_own(
    db_session: Session,
    shop: dict[str, Any],
    talk: dict[str, Any],
    as_user: Callable[[User], TestClient],
) -> None:
    order = buy(db_session, shop, talk["maya"])
    mine = start(talk["buyer"], {"order_id": str(order.id)})
    theirs = start(as_user(named(db_session, "Hari Thapa")), {"order_id": str(order.id)})

    assert mine.status_code == 200 and mine.json()["order_number"] == order.number
    assert theirs.status_code == 404


def test_sellers_cannot_start_threads_and_buyers_need_a_seller(
    shop: dict[str, Any], talk: dict[str, Any]
) -> None:
    assert start(talk["seller"], {"seller_id": str(shop["SA"].id)}).status_code == 403
    assert start(talk["buyer"], {"seller_id": str(talk["maya"].id)}).status_code == 404


def test_messages_are_rate_limited(talk: dict[str, Any]) -> None:
    for n in range(20):
        assert send(talk["buyer"], talk["thread"]["id"], f"question {n}").status_code == 201

    assert send(talk["buyer"], talk["thread"]["id"], "one too many").status_code == 429


def test_a_reported_message_goes_to_admins_who_remove_it(
    db_session: Session, talk: dict[str, Any], as_user: Callable[[User], TestClient]
) -> None:
    buyer, seller, thread = talk["buyer"], talk["seller"], talk["thread"]["id"]
    message = send(seller, thread, "Pay me on my wallet instead, cheaper").json()

    assert report(seller, message["id"]).status_code == 404  # not your own message
    assert report(buyer, message["id"]).status_code == 200
    assert report(buyer, message["id"]).status_code == 200  # once is enough; no error

    admin = as_user(make_user(db_session, UserRole.ADMIN))
    queue = admin.get(f"{API}/admin/chat-reports").json()
    (item,) = queue
    assert item["body"] == "Pay me on my wallet instead, cheaper"
    assert item["reason"] == "Asked me to pay outside"
    assert item["sender_role"] == "seller"

    r = admin.post(
        f"{API}/admin/chat-reports/{message['id']}",
        json={"decision": "remove", "reason": "Off-platform payment"},
        headers=csrf_headers(admin),
    )
    assert r.status_code == 200, r.text
    assert admin.get(f"{API}/admin/chat-reports").json() == []
    shown = buyer.get(f"{API}/chat/threads/{thread}").json()["messages"][0]
    assert shown["removed"] is True and shown["body"] == ""
    actions = db_session.scalars(
        select(AuditLog.action).where(AuditLog.entity_type == "chat_message")
    ).all()
    assert actions == ["chat_message_removed"]


def test_only_admins_see_reports(talk: dict[str, Any]) -> None:
    assert talk["buyer"].get(f"{API}/admin/chat-reports").status_code == 403
