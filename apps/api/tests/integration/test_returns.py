"""Returns and problem reports after delivery (ADR 0022): buyer, seller and admin, and the money."""

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Facts, Order, OrderStatus
from app.modules.orders.models import OrderIssue
from app.modules.payments.models import Payment, PaymentPurpose
from app.modules.users.models import User
from app.modules.users.service import UserRole
from tests.factories.users import csrf_headers, login, make_user
from tests.integration.test_orders import (  # noqa: F401 (fixtures)
    add,
    headers,
    mock_payments,
    offers,
    place,
)

API = "/api/v1"
S = OrderStatus
SELLER_PASSWORD = "test-password-123"  # import_catalogue in the offers fixture


def deliver(session: Session, order_id: uuid.UUID) -> None:
    """Ship, reach the door and complete, as the seller and a rider would."""
    order = session.get(Order, order_id)
    assert order is not None
    rider = make_user(session, UserRole.RIDER)
    seller = Actor(ActorRole.SELLER, order.seller_id)
    by_rider = Actor(ActorRole.RIDER, rider.id)
    steps = [
        (S.SHIPPED, seller, Facts(rider_id=rider.id)),
        (S.DELIVERED_AWAITING_OTP, by_rider, Facts(rider_id=rider.id)),
        (
            S.COMPLETED,
            by_rider,
            Facts(rider_id=rider.id, otp_verified=True, cod_cash_collected=True),
        ),
    ]
    for target, actor, facts in steps:
        escrow_service.transition(
            session, order_id, target, actor=actor, idempotency_key=f"t-{uuid.uuid4()}", facts=facts
        )


@pytest.fixture
def delivered(client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]) -> uuid.UUID:  # noqa: F811
    login(client, make_user(db_session))
    add(client, offers["O1"])
    order_id = uuid.UUID(place(client).json()["orders"][0]["id"])
    deliver(db_session, order_id)
    return order_id


def ask(
    client: TestClient, order_id: uuid.UUID, kind: str, body: dict[str, Any], key: str | None = None
) -> Any:
    return client.post(
        f"{API}/orders/{order_id}/{kind}",
        json=body,
        headers=headers(client, key or str(uuid.uuid4())),
    )


def signed_in(app: Any, user: User, password: str) -> TestClient:
    other = TestClient(app)
    login(other, user, password=password)
    return other


@pytest.fixture
def seller_client(
    app: Any, client: TestClient, db_session: Session, delivered: uuid.UUID
) -> Iterator[TestClient]:
    order = db_session.get(Order, delivered)
    assert order is not None
    seller = db_session.get(User, order.seller_id)
    assert seller is not None
    with signed_in(app, seller, SELLER_PASSWORD) as c:
        yield c


@pytest.fixture
def admin_client(app: Any, client: TestClient, db_session: Session) -> Iterator[TestClient]:
    # Depends on `client`, which points the app at this test's database transaction.
    with signed_in(app, make_user(db_session, UserRole.ADMIN), "correct-horse-battery") as c:
        yield c


@pytest.fixture
def returned(client: TestClient, delivered: uuid.UUID) -> uuid.UUID:
    r = ask(client, delivered, "return", {"reason": "damaged", "details": "Cracked lid"})
    assert r.status_code == 200, r.text
    return delivered


def decide(c: TestClient, order_id: uuid.UUID, body: dict[str, Any], key: str | None = None) -> Any:
    return c.post(
        f"{API}/seller/returns/{order_id}/decision",
        json=body,
        headers={**csrf_headers(c), "Idempotency-Key": key or str(uuid.uuid4())},
    )


def admin_decide(c: TestClient, order_id: uuid.UUID, body: dict[str, Any], key: str) -> Any:
    return c.post(
        f"{API}/admin/returns/{order_id}/decide",
        json=body,
        headers={**csrf_headers(c), "Idempotency-Key": key},
    )


# --- buyer -------------------------------------------------------------------------------------


def test_buyer_returns_a_delivered_order(client: TestClient, delivered: uuid.UUID) -> None:
    before = client.get(f"{API}/orders/{delivered}").json()
    assert before["can_return"] is True and before["can_report"] is True
    assert before["return_until"] is not None

    r = ask(client, delivered, "return", {"reason": "damaged", "details": "  Cracked lid "})

    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "RETURN_REQUESTED"
    assert [(i["kind"], i["reason"], i["details"]) for i in body["issues"]] == [
        ("return", "damaged", "Cracked lid")
    ]
    assert body["can_return"] is False and body["can_report"] is False


def test_the_same_request_twice_writes_once(
    client: TestClient, db_session: Session, delivered: uuid.UUID
) -> None:
    first = ask(client, delivered, "return", {"reason": "wrong_item"}, key="ret-key-1")
    again = ask(client, delivered, "return", {"reason": "wrong_item"}, key="ret-key-1")

    assert again.status_code == 200
    assert again.json() == first.json()
    assert db_session.scalar(select(func.count()).select_from(OrderIssue)) == 1


def test_return_window_edges(client: TestClient, db_session: Session, delivered: uuid.UUID) -> None:
    order = db_session.get(Order, delivered)
    assert order is not None
    order.completed_at = datetime.now(UTC) - timedelta(days=7) + timedelta(minutes=1)
    db_session.commit()
    assert client.get(f"{API}/orders/{delivered}").json()["can_return"] is True

    order.completed_at = datetime.now(UTC) - timedelta(days=7) - timedelta(minutes=1)
    db_session.commit()
    closed = client.get(f"{API}/orders/{delivered}").json()
    assert closed["can_return"] is False and closed["can_report"] is False
    assert closed["return_until"] is None
    late = ask(client, delivered, "return", {"reason": "damaged"})
    assert (late.status_code, late.json()["code"]) == (409, "transition_guard_failed")


def test_someone_else_gets_404(app: Any, db_session: Session, delivered: uuid.UUID) -> None:
    with signed_in(app, make_user(db_session), "correct-horse-battery") as other:
        r = ask(other, delivered, "return", {"reason": "damaged"})
    assert (r.status_code, r.json()["code"]) == (404, "order_not_found")


def test_a_guest_returns_from_the_device_they_ordered_on(
    app: Any,
    client: TestClient,
    db_session: Session,
    offers: dict[str, uuid.UUID],  # noqa: F811
) -> None:
    add(client, offers["O1"])
    order_id = uuid.UUID(place(client).json()["orders"][0]["id"])
    deliver(db_session, order_id)

    with TestClient(app) as elsewhere:
        assert ask(elsewhere, order_id, "return", {"reason": "damaged"}).status_code == 404
    assert ask(client, order_id, "return", {"reason": "damaged"}).status_code == 200


def test_an_undelivered_order_cannot_be_returned(
    client: TestClient,
    offers: dict[str, uuid.UUID],  # noqa: F811
) -> None:
    add(client, offers["O1"])
    order_id = place(client).json()["orders"][0]["id"]

    r = ask(client, order_id, "return", {"reason": "damaged"})

    assert (r.status_code, r.json()["code"]) == (409, "illegal_transition")
    assert client.get(f"{API}/orders/{order_id}").json()["can_return"] is False


def test_something_else_needs_details(client: TestClient, delivered: uuid.UUID) -> None:
    assert (
        ask(client, delivered, "return", {"reason": "other", "details": "   "}).status_code == 422
    )
    ok = ask(client, delivered, "return", {"reason": "other", "details": "The colour is wrong"})
    assert ok.status_code == 200


def test_a_problem_report_becomes_an_admin_dispute(
    client: TestClient, admin_client: TestClient, delivered: uuid.UUID
) -> None:
    r = ask(client, delivered, "problem", {"reason": "not_as_described"})

    assert r.json()["status"] == "DISPUTED"
    cases = admin_client.get(f"{API}/admin/disputes").json()["items"]
    assert [(c["id"], c["origin"]) for c in cases] == [(str(delivered), "after_completion")]


# --- seller ------------------------------------------------------------------------------------


def test_seller_lists_return_requests(seller_client: TestClient, returned: uuid.UUID) -> None:
    items = seller_client.get(f"{API}/seller/returns").json()["items"]

    assert [i["id"] for i in items] == [str(returned)]
    assert items[0]["issue"] == {
        "kind": "return",
        "reason": "damaged",
        "details": "Cracked lid",
        "created_at": items[0]["issue"]["created_at"],
    }
    assert items[0]["requested_at"]


@pytest.mark.parametrize(("kind", "queue"), [("return", "returns"), ("problem", "disputes")])
def test_a_seller_can_page_through_every_return_and_dispute(
    monkeypatch: pytest.MonkeyPatch,
    client: TestClient,
    seller_client: TestClient,
    db_session: Session,
    offers: dict[str, uuid.UUID],  # noqa: F811
    delivered: uuid.UUID,
    kind: str,
    queue: str,
) -> None:
    monkeypatch.setattr("app.modules.sellers.service.ORDER_PAGE_SIZE", 2)
    order_ids = [delivered]
    for _ in range(2):
        add(client, offers["O1"])
        order_ids.append(uuid.UUID(place(client).json()["orders"][0]["id"]))
        deliver(db_session, order_ids[-1])
    for order_id in order_ids:
        r = ask(client, order_id, kind, {"reason": "damaged", "details": "Cracked lid"})
        assert r.status_code == 200, r.text
    for hours, order_id in enumerate(reversed(order_ids)):  # the first one waits the longest
        since = datetime.now(UTC) - timedelta(hours=hours)
        db_session.execute(update(Order).where(Order.id == order_id).values(updated_at=since))

    first = seller_client.get(f"{API}/seller/{queue}").json()
    rest = seller_client.get(f"{API}/seller/{queue}", params={"offset": 2}).json()

    assert (len(first["items"]), first["total"], first["next_offset"]) == (2, 3, 2)
    assert (len(rest["items"]), rest["total"], rest["next_offset"]) == (1, 3, None)
    assert [i["id"] for i in first["items"] + rest["items"]] == [str(i) for i in order_ids]


def test_refund_on_cod_returns_the_cash_part(
    seller_client: TestClient, client: TestClient, db_session: Session, returned: uuid.UUID
) -> None:
    r = decide(seller_client, returned, {"decision": "refund"})

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "REFUNDED"
    order = client.get(f"{API}/orders/{returned}").json()
    assert order["cash_refund_paisa"] == order["total_paisa"] - order["deposit_paisa"] > 0
    assert order["refund"] is None  # nothing was paid online
    assert escrow_service.invariant_violations(db_session, returned) == []
    assert seller_client.get(f"{API}/seller/returns").json()["items"] == []


@pytest.mark.usefixtures("mock_payments")
def test_refund_on_prepaid_goes_back_through_the_gateway_once(
    app: Any,
    client: TestClient,
    db_session: Session,
    offers: dict[str, uuid.UUID],  # noqa: F811
) -> None:
    login(client, make_user(db_session))
    add(client, offers["O1"])
    body = place(client, "esewa").json()
    payment_id = body["payment"]["url"].split("payment=")[1].split("&")[0]
    paid = client.post(
        f"{API}/payments/{payment_id}/confirm",
        json={"params": {"status": "success", "ref": "MOCK-123"}},
        headers=csrf_headers(client),
    )
    assert paid.status_code == 200, paid.text
    order_id = uuid.UUID(body["orders"][0]["id"])
    deliver(db_session, order_id)
    assert ask(client, order_id, "return", {"reason": "wrong_item"}).status_code == 200
    order = db_session.get(Order, order_id)
    assert order is not None
    seller = db_session.get(User, order.seller_id)
    assert seller is not None

    with signed_in(app, seller, SELLER_PASSWORD) as sc:
        assert decide(sc, order_id, {"decision": "refund"}, key="refund-1").status_code == 200
        assert decide(sc, order_id, {"decision": "refund"}, key="refund-1").status_code == 200

    refunds = db_session.scalars(
        select(Payment).where(
            Payment.order_id == order_id, Payment.purpose == PaymentPurpose.REFUND
        )
    ).all()
    assert [p.amount_paisa for p in refunds] == [order.total_paisa]
    detail = client.get(f"{API}/orders/{order_id}").json()
    assert detail["refund"]["amount_paisa"] == order.total_paisa
    assert detail["cash_refund_paisa"] == 0
    assert escrow_service.invariant_violations(db_session, order_id) == []


def test_reject_needs_a_note_and_leaves_a_problem_report(
    seller_client: TestClient, client: TestClient, delivered: uuid.UUID
) -> None:
    until = client.get(f"{API}/orders/{delivered}").json()["return_until"]
    assert ask(client, delivered, "return", {"reason": "damaged"}).status_code == 200

    bare = decide(seller_client, delivered, {"decision": "reject"})
    assert (bare.status_code, bare.json()["code"]) == (400, "reason_required")
    r = decide(seller_client, delivered, {"decision": "reject", "note": "No damage in photos"})
    assert r.json()["status"] == "COMPLETED"

    after = client.get(f"{API}/orders/{delivered}").json()
    assert (after["can_return"], after["can_report"]) == (False, True)
    assert after["return_until"] == until  # the window is not restarted
    again = ask(client, delivered, "return", {"reason": "damaged"})
    assert (again.status_code, again.json()["code"]) == (409, "issue_exists")
    assert ask(client, delivered, "problem", {"reason": "damaged"}).json()["status"] == "DISPUTED"


def test_escalate_opens_a_dispute(
    seller_client: TestClient, admin_client: TestClient, returned: uuid.UUID
) -> None:
    r = decide(seller_client, returned, {"decision": "escalate", "note": "Buyer used it"})

    assert r.json()["status"] == "DISPUTED"
    cases = admin_client.get(f"{API}/admin/disputes").json()["items"]
    assert [c["origin"] for c in cases] == ["return_contested"]


def test_another_seller_gets_404(app: Any, db_session: Session, returned: uuid.UUID) -> None:
    from app.modules.catalog.models import Offer

    order = db_session.get(Order, returned)
    assert order is not None
    other_id = db_session.scalar(select(Offer.seller_id).where(Offer.seller_id != order.seller_id))
    other = db_session.get(User, other_id)
    assert other is not None
    with signed_in(app, other, SELLER_PASSWORD) as c:
        r = decide(c, returned, {"decision": "refund"})
        assert c.get(f"{API}/seller/returns").json()["items"] == []
    assert (r.status_code, r.json()["code"]) == (404, "order_not_found")


# --- admin -------------------------------------------------------------------------------------


def test_admin_sees_waiting_returns_and_the_count(
    admin_client: TestClient, returned: uuid.UUID
) -> None:
    assert admin_client.get(f"{API}/admin/overview").json()["returns_waiting"] == 1
    items = admin_client.get(f"{API}/admin/returns").json()["items"]
    assert [i["id"] for i in items] == [str(returned)]
    assert items[0]["issue"]["reason"] == "damaged"
    assert items[0]["refund_to_buyer_paisa"] == items[0]["total_paisa"]


def test_admin_refund_is_audited_once(
    admin_client: TestClient, client: TestClient, returned: uuid.UUID
) -> None:
    first = admin_decide(admin_client, returned, {"outcome": "refund"}, "admin-key-1")
    again = admin_decide(admin_client, returned, {"outcome": "refund"}, "admin-key-1")

    assert first.status_code == 200, first.text
    assert again.json() == first.json()
    assert first.json()["action"] == "return_refunded"
    log = admin_client.get(f"{API}/admin/audit-log").json()["items"]
    assert [e["action"] for e in log].count("return_refunded") == 1
    assert client.get(f"{API}/orders/{returned}").json()["status"] == "REFUNDED"


def test_admin_reject_needs_a_reason(admin_client: TestClient, returned: uuid.UUID) -> None:
    r = admin_decide(admin_client, returned, {"outcome": "reject"}, "admin-key-2")
    assert (r.status_code, r.json()["code"]) == (400, "reason_required")
    ok = admin_decide(
        admin_client, returned, {"outcome": "reject", "reason": "Out of policy"}, "admin-key-3"
    )
    assert ok.json()["status"] == "COMPLETED"


def test_buyers_and_sellers_cannot_use_the_admin_queue(
    client: TestClient, seller_client: TestClient, returned: uuid.UUID
) -> None:
    assert client.get(f"{API}/admin/returns").status_code == 403
    assert seller_client.get(f"{API}/admin/returns").status_code == 403


def test_a_reported_problem_reaches_the_seller_and_the_admin_in_the_buyers_words(
    client: TestClient,
    seller_client: TestClient,
    admin_client: TestClient,
    delivered: uuid.UUID,
) -> None:
    body = {"reason": "missing_items", "details": "No charger in the box"}
    assert ask(client, delivered, "problem", body).status_code == 200

    assert seller_client.get(f"{API}/seller/returns").json()["items"] == []
    disputes = seller_client.get(f"{API}/seller/disputes").json()
    assert [d["id"] for d in disputes["items"]] == [str(delivered)]
    assert disputes["items"][0]["issue"]["details"] == "No charger in the box"

    case = admin_client.get(f"{API}/admin/disputes").json()["items"][0]
    assert case["issue"]["reason"] == "missing_items"
    assert case["issue"]["details"] == "No charger in the box"
    assert case["release_to_seller_paisa"] == 0  # already paid: closing moves no money


def test_the_seller_dashboard_counts_returns_to_decide(
    seller_client: TestClient, returned: uuid.UUID
) -> None:
    assert seller_client.get(f"{API}/seller/dashboard").json()["returns_waiting"] == 1
