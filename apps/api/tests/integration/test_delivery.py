"""Shipping, the rider's day and the delivery code (docs/state-machines.md T7 to T16, ADR 0008)."""

import logging
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.delivery import service as delivery_service
from app.modules.delivery.codes import ConsoleOtpSender
from app.modules.delivery.models import DeliveryOtp, DeliveryTask, OtpStatus, TaskStatus
from app.modules.escrow import service as escrow_service
from app.modules.escrow.models import LedgerAccount
from app.modules.users.models import User, UserRole
from app.modules.users.service import find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"
SELLER_PASSWORD = "test-password-123"
ADDRESS: dict[str, Any] = {
    "recipient_name": "Sita Demo",
    "phone": "9800000033",
    "province": "Bagmati",
    "district": "Kathmandu",
    "municipality": "Kathmandu Metropolitan City",
    "ward": 4,
    "tole": "Maharajgunj",
    "landmark": "Opposite the hospital gate",
}
A = LedgerAccount


# --- fixtures and helpers -------------------------------------------------------------------


@pytest.fixture
def catalogue(db_session: Session) -> dict[str, Any]:
    """Two sellers; O1 (Rs 2,000 + Rs 100 delivery) from SA, O2 (Rs 500) from SB."""
    sa, sb = seller("SA"), seller("SB")
    import_catalogue(
        db_session,
        [sa, sb],
        [
            product("O1", name="Kettle", offers=[offer("SA", 200_000, fee=10_000, stock=5)]),
            product("O2", name="Socks", offers=[offer("SB", 50_000, stock=5)]),
        ],
        demo_password=SELLER_PASSWORD,
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    return {
        "offers": dict(rows),
        "SA": find_by_email(db_session, sa.email),
        "SB": find_by_email(db_session, sb.email),
    }


@pytest.fixture
def clients(app: FastAPI, db_session: Session) -> Iterator[list[TestClient]]:
    """Separate cookie jars for buyer, seller and riders, all on the test's transaction."""
    app.dependency_overrides[get_db] = lambda: db_session
    opened: list[TestClient] = []
    yield opened
    for c in opened:
        c.__exit__(None, None, None)
    app.dependency_overrides.clear()


def new_client(app: FastAPI, clients: list[TestClient], user: User | None = None) -> TestClient:
    c = TestClient(app)
    c.__enter__()
    clients.append(c)
    if user is not None and user.role is UserRole.SELLER:
        login(c, user, SELLER_PASSWORD)  # sellers come from the catalogue import
    elif user is not None:
        login(c, user)
    return c


def h(c: TestClient, key: str | None = None) -> dict[str, str]:
    headers = csrf_headers(c) if "tcn_csrf" in c.cookies else {}
    if key:
        headers["Idempotency-Key"] = key
    return headers


def place_cod(buyer: TestClient, offer_id: uuid.UUID) -> dict[str, Any]:
    r = buyer.post(
        f"{API}/cart/items", json={"offer_id": str(offer_id), "quantity": 1}, headers=h(buyer)
    )
    assert r.status_code == 201, r.text
    q = buyer.post(f"{API}/checkout/quote", json={"address": ADDRESS}, headers=h(buyer))
    r = buyer.post(
        f"{API}/checkout",
        json={
            "address": ADDRESS,
            "payment_method": "cod",
            "expected_total_paisa": q.json()["total_paisa"],
        },
        headers=h(buyer, str(uuid.uuid4())),
    )
    assert r.status_code == 201, r.text
    order: dict[str, Any] = r.json()["orders"][0]
    return order


def ship(seller_client: TestClient, order_id: str, key: str | None = None) -> Any:
    return seller_client.post(
        f"{API}/seller/orders/{order_id}/ship", headers=h(seller_client, key or str(uuid.uuid4()))
    )


def only_task(rider: TestClient) -> dict[str, Any]:
    tasks = rider.get(f"{API}/rider/tasks").json()["items"]
    assert len(tasks) == 1, tasks
    task: dict[str, Any] = tasks[0]
    return task


def codes(outbox: "FakeSender") -> list[str]:
    return [code for _, _, code in outbox.sent]


def verify(rider: TestClient, task_id: str, code: str, *, cash: bool = True) -> Any:
    return rider.post(
        f"{API}/rider/tasks/{task_id}/verify-otp",
        json={"code": code, "cash_collected": cash},
        headers=h(rider),
    )


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


@pytest.fixture
def world(
    app: FastAPI, clients: list[TestClient], db_session: Session, catalogue: dict[str, Any]
) -> dict[str, Any]:
    rider_user = make_user(db_session, UserRole.RIDER)
    return {
        "buyer": new_client(app, clients),
        "seller": new_client(app, clients, catalogue["SA"]),
        "rider": new_client(app, clients, rider_user),
        "rider_user": rider_user,
        "offers": catalogue["offers"],
    }


class FakeSender:
    """Records codes instead of texting them (AGENTS.md: OTP senders are faked in tests)."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []

    def send(self, *, phone: str, order_number: str, code: str) -> None:
        self.sent.append((phone, order_number, code))


@pytest.fixture(autouse=True)
def outbox(monkeypatch: pytest.MonkeyPatch) -> FakeSender:
    fake = FakeSender()
    monkeypatch.setattr(delivery_service, "sender", lambda: fake)
    return fake


def at_door(w: dict[str, Any], outbox: FakeSender) -> tuple[dict[str, Any], str]:
    order = place_cod(w["buyer"], w["offers"]["O1"])
    assert ship(w["seller"], order["id"]).status_code == 200
    task = only_task(w["rider"])
    r = w["rider"].post(f"{API}/rider/tasks/{task['id']}/arrived", headers=h(w["rider"]))
    assert r.status_code == 200, r.text
    return r.json(), codes(outbox)[-1]


def status(w: dict[str, Any], order_id: str) -> str:
    value: str = w["buyer"].get(f"{API}/orders/{order_id}").json()["status"]
    return value


# --- the happy paths ------------------------------------------------------------------------


class TestCashOnDelivery:
    def test_ship_arrive_verify_releases_the_money(
        self, world: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        w = world
        order = place_cod(w["buyer"], w["offers"]["O1"])
        assert order["status"] == "COD_PENDING"

        shipped = ship(w["seller"], order["id"])
        assert shipped.status_code == 200, shipped.text
        assert shipped.json()["status"] == "SHIPPED" and shipped.json()["delivery_attempts"] == 1

        task = only_task(w["rider"])
        assert task["status"] == "assigned" and task["order_number"] == order["number"]
        assert task["cod_to_collect_paisa"] == 210_000
        assert task["address"]["landmark"] == ADDRESS["landmark"]
        # A rider sees the cash to collect and nothing else about money (AGENTS.md 8.1).
        assert set(task["items"][0]) == {"name_en", "name_ne", "variant_attributes", "quantity"}
        assert "total_paisa" not in task

        r = w["rider"].post(f"{API}/rider/tasks/{task['id']}/arrived", headers=h(w["rider"]))
        assert r.json()["status"] == "arrived"
        assert r.json()["otp"]["attempts_left"] == 5 and r.json()["otp"]["reissues_left"] == 3
        assert status(w, order["id"]) == "DELIVERED_AWAITING_OTP"
        detail = w["buyer"].get(f"{API}/orders/{order['id']}").json()
        assert detail["delivery_code_expires_at"] == r.json()["otp"]["expires_at"]
        [code] = codes(outbox)
        assert outbox.sent[0][:2] == ("9800000033", order["number"])  # the address phone

        forgot = verify(w["rider"], task["id"], code, cash=False)
        assert forgot.status_code == 400 and forgot.json()["code"] == "cod_cash_required"
        bad = verify(w["rider"], task["id"], wrong(code))
        assert bad.status_code == 400 and bad.json()["code"] == "otp_incorrect"
        assert "4 attempts left" in bad.json()["detail"]  # the forgotten tick cost nothing

        done = verify(w["rider"], task["id"], code)
        assert done.status_code == 200, done.text
        assert done.json()["status"] == "delivered"
        assert status(w, order["id"]) == "COMPLETED"

        order_id = uuid.UUID(order["id"])
        balances = escrow_service.balances(db_session, order_id)
        assert balances[A.ESCROW] == 0 and balances[A.COD_COLLECTED] == 0
        assert balances[A.PLATFORM] == 10_500  # 5% of Rs 2,100
        assert balances[A.SELLER] == 199_500
        assert escrow_service.invariant_violations(db_session, order_id) == []
        row = db_session.get(DeliveryTask, uuid.UUID(task["id"]))
        assert row is not None and row.cod_collected_paisa == 210_000
        assert w["rider"].get(f"{API}/rider/tasks").json()["items"] == []

    def test_retried_confirmation_changes_nothing(
        self, world: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        task, code = at_door(world, outbox)
        assert verify(world["rider"], task["id"], code).status_code == 200
        entries = len(escrow_service.ledger_entries(db_session, uuid.UUID(task["order_id"])))

        again = verify(world["rider"], task["id"], code)

        assert again.status_code == 200 and again.json()["status"] == "delivered"
        after = escrow_service.ledger_entries(db_session, uuid.UUID(task["order_id"]))
        assert len(after) == entries

    def test_arriving_twice_sends_one_code(self, world: dict[str, Any], outbox: FakeSender) -> None:
        task, _ = at_door(world, outbox)
        world["rider"].post(f"{API}/rider/tasks/{task['id']}/arrived", headers=h(world["rider"]))
        assert len(codes(outbox)) == 1

    def test_the_code_is_stored_only_as_a_hash(
        self, world: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        task, code = at_door(world, outbox)
        otp = db_session.scalars(
            select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == uuid.UUID(task["id"]))
        ).one()
        assert code not in otp.code_hash and len(otp.code_hash) == 64


@pytest.fixture
def mock_esewa(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("ESEWA_MODE", "mock")
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


@pytest.mark.usefixtures("mock_esewa")
def test_prepaid_order_is_released_after_the_code(
    world: dict[str, Any], db_session: Session, outbox: FakeSender
) -> None:
    w = world
    buyer = w["buyer"]
    buyer.post(
        f"{API}/cart/items",
        json={"offer_id": str(w["offers"]["O1"]), "quantity": 1},
        headers=h(buyer),
    )
    total = buyer.post(f"{API}/checkout/quote", json={"address": ADDRESS}, headers=h(buyer)).json()[
        "total_paisa"
    ]
    placed = buyer.post(
        f"{API}/checkout",
        json={"address": ADDRESS, "payment_method": "esewa", "expected_total_paisa": total},
        headers=h(buyer, "prepaid-delivery-1"),
    ).json()
    payment_id = placed["payment"]["url"].split("payment=")[1].split("&")[0]
    buyer.post(
        f"{API}/payments/{payment_id}/confirm",
        json={"params": {"status": "success", "ref": "MOCK-DELIVERY-1"}},
    )
    order_id = placed["orders"][0]["id"]
    assert status(w, order_id) == "PAID_HELD"

    ship(w["seller"], order_id)
    task = only_task(w["rider"])
    assert task["cod_to_collect_paisa"] == 0
    w["rider"].post(f"{API}/rider/tasks/{task['id']}/arrived", headers=h(w["rider"]))
    # Prepaid: no cash to collect, so the tick is not needed.
    done = verify(w["rider"], task["id"], codes(outbox)[-1], cash=False)

    assert done.status_code == 200
    balances = escrow_service.balances(db_session, uuid.UUID(order_id))
    assert balances[A.ESCROW] == 0 and balances[A.SELLER] == 199_500
    assert escrow_service.invariant_violations(db_session, uuid.UUID(order_id)) == []


# --- code limits ----------------------------------------------------------------------------


class TestCodeLimits:
    def test_fifth_wrong_code_locks_and_disputes(
        self, world: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        task, code = at_door(world, outbox)
        for left in (4, 3, 2, 1):
            r = verify(world["rider"], task["id"], wrong(code))
            assert f"{left} attempts left" in r.json()["detail"]

        r = verify(world["rider"], task["id"], wrong(code))

        assert r.status_code == 409 and r.json()["code"] == "otp_locked"
        assert status(world, task["order_id"]) == "DISPUTED"
        row = db_session.get(DeliveryTask, uuid.UUID(task["id"]))
        assert row is not None and row.status is TaskStatus.DISPUTED
        # Even the right code no longer works.
        late = verify(world["rider"], task["id"], code)
        assert late.status_code == 409 and late.json()["code"] == "delivery_not_active"

    def test_expired_code_needs_a_new_one(
        self, world: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        task, old = at_door(world, outbox)
        otp = db_session.scalars(
            select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == uuid.UUID(task["id"]))
        ).one()
        otp.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db_session.flush()

        expired = verify(world["rider"], task["id"], old)
        assert expired.status_code == 409 and expired.json()["code"] == "otp_expired"

        r = world["rider"].post(
            f"{API}/rider/tasks/{task['id']}/resend-otp", headers=h(world["rider"])
        )
        assert r.status_code == 200 and r.json()["otp"]["reissues_left"] == 2
        new = codes(outbox)[-1]
        if new != old:  # one in a million they match
            assert verify(world["rider"], task["id"], old).json()["code"] == "otp_incorrect"
        assert verify(world["rider"], task["id"], new).status_code == 200

    def test_too_many_new_codes_disputes(
        self, world: dict[str, Any], db_session: Session, outbox: FakeSender
    ) -> None:
        task, _ = at_door(world, outbox)
        url = f"{API}/rider/tasks/{task['id']}/resend-otp"
        for _ in range(3):
            assert world["rider"].post(url, headers=h(world["rider"])).status_code == 200

        r = world["rider"].post(url, headers=h(world["rider"]))

        assert r.status_code == 409 and r.json()["code"] == "otp_locked"
        assert status(world, task["order_id"]) == "DISPUTED"
        otp = db_session.scalars(
            select(DeliveryOtp).where(DeliveryOtp.delivery_task_id == uuid.UUID(task["id"]))
        ).one()
        assert otp.status is OtpStatus.LOCKED

    def test_code_before_arriving(self, world: dict[str, Any]) -> None:
        order = place_cod(world["buyer"], world["offers"]["O1"])
        ship(world["seller"], order["id"])
        task = only_task(world["rider"])

        r = verify(world["rider"], task["id"], "123456")

        assert r.status_code == 409 and r.json()["code"] == "delivery_not_arrived"

    @pytest.mark.parametrize("code", ["12345", "1234567", "abcdef", ""])
    def test_code_must_be_six_digits(
        self, world: dict[str, Any], outbox: FakeSender, code: str
    ) -> None:
        task, _ = at_door(world, outbox)
        assert verify(world["rider"], task["id"], code).status_code == 422


# --- failed attempts and re-shipping --------------------------------------------------------


class TestFailedDelivery:
    def _fail(self, w: dict[str, Any], reason: str = "not_home", note: str | None = None) -> Any:
        task = only_task(w["rider"])
        return w["rider"].post(
            f"{API}/rider/tasks/{task['id']}/failed",
            json={"reason": reason, "note": note},
            headers=h(w["rider"]),
        )

    def test_failed_attempt_records_the_reason(
        self, world: dict[str, Any], outbox: FakeSender
    ) -> None:
        task, _ = at_door(world, outbox)
        r = self._fail(world, "refused", "Buyer changed their mind")

        assert r.status_code == 200 and r.json()["status"] == "failed"
        detail = world["buyer"].get(f"{API}/orders/{task['order_id']}").json()
        assert detail["status"] == "FAILED_DELIVERY"
        assert detail["events"][-1]["reason"] == "refused: Buyer changed their mind"

    def test_unknown_reason_is_refused(self, world: dict[str, Any]) -> None:
        order = place_cod(world["buyer"], world["offers"]["O1"])
        ship(world["seller"], order["id"])
        assert self._fail(world, "dog_ate_it").status_code == 422

    def test_three_attempts_then_no_more(self, world: dict[str, Any]) -> None:
        order = place_cod(world["buyer"], world["offers"]["O1"])
        for attempt in (1, 2, 3):
            r = ship(world["seller"], order["id"])
            assert r.status_code == 200 and r.json()["delivery_attempts"] == attempt
            assert self._fail(world).status_code == 200

        listed = world["seller"].get(f"{API}/seller/orders").json()["items"][0]
        assert listed["status"] == "FAILED_DELIVERY" and listed["can_ship"] is False

        r = ship(world["seller"], order["id"])

        assert r.status_code == 409 and r.json()["code"] == "transition_guard_failed"
        assert world["rider"].get(f"{API}/rider/tasks").json()["items"] == []


# --- assignment and isolation ---------------------------------------------------------------


class TestAssignment:
    def test_the_least_busy_rider_gets_the_next_parcel(
        self, app: FastAPI, clients: list[TestClient], db_session: Session, world: dict[str, Any]
    ) -> None:
        second = make_user(db_session, UserRole.RIDER)
        other = new_client(app, clients, second)
        first_order = place_cod(world["buyer"], world["offers"]["O1"])
        second_order = place_cod(world["buyer"], world["offers"]["O1"])

        ship(world["seller"], first_order["id"])
        ship(world["seller"], second_order["id"])

        # One each; which rider gets the first parcel is a tie-break, not part of the rule.
        mine, theirs = only_task(world["rider"]), only_task(other)
        assert {mine["order_id"], theirs["order_id"]} == {first_order["id"], second_order["id"]}

    def test_no_rider_means_no_shipping(
        self,
        app: FastAPI,
        clients: list[TestClient],
        db_session: Session,
        catalogue: dict[str, Any],
    ) -> None:
        buyer = new_client(app, clients)
        seller_client = new_client(app, clients, catalogue["SA"])
        order = place_cod(buyer, catalogue["offers"]["O1"])

        r = ship(seller_client, order["id"])

        assert r.status_code == 409 and r.json()["code"] == "no_rider_available"
        assert buyer.get(f"{API}/orders/{order['id']}").json()["status"] == "COD_PENDING"
        assert db_session.scalars(select(DeliveryTask)).all() == []

    def test_shipping_twice_with_one_key_assigns_once(
        self, world: dict[str, Any], db_session: Session
    ) -> None:
        order = place_cod(world["buyer"], world["offers"]["O1"])
        assert ship(world["seller"], order["id"], "ship-key-1").status_code == 200
        assert ship(world["seller"], order["id"], "ship-key-1").status_code == 200
        assert len(db_session.scalars(select(DeliveryTask)).all()) == 1

    def test_shipping_twice_with_new_keys_is_illegal(self, world: dict[str, Any]) -> None:
        order = place_cod(world["buyer"], world["offers"]["O1"])
        ship(world["seller"], order["id"])
        r = ship(world["seller"], order["id"])
        assert r.status_code == 409 and r.json()["code"] == "illegal_transition"

    def test_sellers_see_and_ship_only_their_orders(
        self,
        app: FastAPI,
        clients: list[TestClient],
        world: dict[str, Any],
        catalogue: dict[str, Any],
    ) -> None:
        order = place_cod(world["buyer"], world["offers"]["O1"])  # SA's order
        other_seller = new_client(app, clients, catalogue["SB"])

        assert other_seller.get(f"{API}/seller/orders").json()["items"] == []
        r = ship(other_seller, order["id"])
        assert r.status_code == 404 and r.json()["code"] == "order_not_found"

    def test_riders_see_only_their_tasks(
        self,
        app: FastAPI,
        clients: list[TestClient],
        db_session: Session,
        world: dict[str, Any],
        outbox: FakeSender,
    ) -> None:
        task, code = at_door(world, outbox)
        stranger = new_client(app, clients, make_user(db_session, UserRole.RIDER))

        assert stranger.get(f"{API}/rider/tasks").json()["items"] == []
        assert stranger.get(f"{API}/rider/tasks/{task['id']}").status_code == 404
        r = verify(stranger, task["id"], code)
        assert r.status_code == 404 and r.json()["code"] == "delivery_task_not_found"
        assert status(world, task["order_id"]) == "DELIVERED_AWAITING_OTP"

    def test_buyers_cannot_use_rider_or_seller_routes(self, world: dict[str, Any]) -> None:
        buyer = world["buyer"]
        assert buyer.get(f"{API}/rider/tasks").status_code == 401  # guest: not signed in
        assert world["seller"].get(f"{API}/rider/tasks").status_code == 403
        assert world["rider"].get(f"{API}/seller/orders").status_code == 403


def test_console_sender_logs_the_code_in_development(caplog: pytest.LogCaptureFixture) -> None:
    logger = logging.getLogger("app.delivery")
    caplog.handler.setLevel(logging.INFO)
    logger.addHandler(caplog.handler)
    logger.setLevel(logging.INFO)
    try:
        ConsoleOtpSender().send(phone="9800000033", order_number="CM-001001-1", code="123456")
    finally:
        logger.removeHandler(caplog.handler)
    assert "delivery code for order CM-001001-1 to 9800000033: 123456" in caplog.text
