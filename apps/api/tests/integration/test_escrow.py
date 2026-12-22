"""Every order transition (T1 to T25), the illegal ones, and the ledger invariants (ADR 0002).

Each test drives a real order through escrow.service against PostgreSQL and checks the
invariants after every step (AGENTS.md 8.3: "A test asserts this after every state-machine test").
"""

import random
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer
from app.modules.escrow import machine
from app.modules.escrow import service as escrow
from app.modules.escrow.models import (
    ActorRole,
    LedgerAccount,
    LedgerEntry,
    Order,
    OrderEvent,
    OrderStatus,
    PaymentMethod,
    RiskLevel,
)
from app.modules.users.service import UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import make_user

S = OrderStatus
A = LedgerAccount
PRICE = 250_000  # paisa per unit, from the catalogue factory below
FEE = 10_000
QTY = 2
TOTAL = PRICE * QTY + FEE  # Rs 5,100
DEPOSIT = 20_000


@dataclass
class World:
    session: Session
    buyer: escrow.Actor
    seller: escrow.Actor
    rider: escrow.Actor
    admin: escrow.Actor
    offer_id: uuid.UUID

    def stock(self) -> int:
        self.session.expire_all()
        return self.session.get(Offer, self.offer_id).stock  # type: ignore[union-attr]


@pytest.fixture
def world(db_session: Session) -> World:
    import_catalogue(
        db_session,
        [seller("SE")],
        [product("E1", offers=[offer("SE", PRICE, fee=FEE, stock=10)])],
        demo_password="test-password-123",
    )
    off = db_session.scalars(select(Offer)).one()
    assert off.price_paisa == PRICE and off.delivery_fee_paisa == FEE
    buyer = make_user(db_session)
    rider = make_user(db_session, UserRole.RIDER)
    admin = make_user(db_session, UserRole.ADMIN)
    return World(
        db_session,
        escrow.Actor(ActorRole.BUYER, buyer.id),
        escrow.Actor(ActorRole.SELLER, off.seller_id),
        escrow.Actor(ActorRole.RIDER, rider.id),
        escrow.Actor(ActorRole.ADMIN, admin.id),
        off.id,
    )


def place(w: World, method: PaymentMethod, *, risk: RiskLevel = RiskLevel.MEDIUM) -> Order:
    deposit = DEPOSIT if method is PaymentMethod.COD and risk is RiskLevel.HIGH else 0
    checkout = escrow.create_checkout(
        w.session,
        escrow.NewCheckout(
            buyer_id=w.buyer.user_id,  # type: ignore[arg-type]
            guest_token_hash=None,
            idempotency_key=f"test-{uuid.uuid4()}",
            address={"district": "Lalitpur"},
            payment_method=method,
            orders=[
                escrow.NewOrder(
                    seller_id=w.seller.user_id,  # type: ignore[arg-type]
                    ships_from_district="Kathmandu",
                    subtotal_paisa=PRICE * QTY,
                    delivery_fee_paisa=FEE,
                    earliest_date=date(2026, 12, 9),
                    latest_date=date(2026, 12, 10),
                    risk_level=risk if method is PaymentMethod.COD else None,
                    deposit_paisa=deposit,
                    items=[
                        escrow.NewItem(
                            offer_id=w.offer_id,
                            product_slug="e1",
                            name_en="Test product",
                            name_ne=None,
                            variant_attributes={},
                            image=None,
                            unit_price_paisa=PRICE,
                            quantity=QTY,
                        )
                    ],
                )
            ],
        ),
    )
    w.session.commit()
    return checkout.orders[0]


def move(
    w: World,
    order: Order,
    target: OrderStatus,
    actor: escrow.Actor,
    *,
    reason: str | None = None,
    key: str | None = None,
    now: datetime | None = None,
    **facts: object,
) -> Order:
    result = escrow.transition(
        w.session,
        order.id,
        target,
        actor=actor,
        idempotency_key=key or f"k-{uuid.uuid4()}",
        reason=reason,
        facts=escrow.Facts(**facts),  # type: ignore[arg-type]
        now=now,
    )
    assert result.status is target
    assert_consistent(w, order)
    return result


def assert_consistent(w: World, order: Order) -> None:
    assert escrow.invariant_violations(w.session, order.id) == []


def held(w: World, order: Order) -> int:
    return escrow.balances(w.session, order.id)[A.ESCROW]


def rider_facts(w: World) -> dict[str, object]:
    return {"rider_id": w.rider.user_id}


# --- Reaching each state ------------------------------------------------------------------------


def paid_held(w: World) -> Order:
    order = place(w, PaymentMethod.ESEWA)
    return move(w, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=TOTAL)


def cod_pending(w: World, *, deposit: bool = False) -> Order:
    if not deposit:
        return place(w, PaymentMethod.COD)
    order = place(w, PaymentMethod.COD, risk=RiskLevel.HIGH)
    return move(w, order, S.COD_PENDING, escrow.SYSTEM, payment_verified_paisa=DEPOSIT)


def shipped(w: World, *, prepaid: bool = False, deposit: bool = False) -> Order:
    if prepaid:
        return move(w, paid_held(w), S.SHIPPED, w.seller, **rider_facts(w))
    return move(w, cod_pending(w, deposit=deposit), S.SHIPPED, w.seller, **rider_facts(w))


def at_door(w: World, **kwargs: bool) -> Order:
    return move(w, shipped(w, **kwargs), S.DELIVERED_AWAITING_OTP, w.rider, **rider_facts(w))


def completed(w: World, **kwargs: bool) -> Order:
    return move(
        w,
        at_door(w, **kwargs),
        S.COMPLETED,
        w.rider,
        otp_verified=True,
        cod_cash_collected=True,
        **rider_facts(w),
    )


def failed(w: World, **kwargs: bool) -> Order:
    return move(
        w, shipped(w, **kwargs), S.FAILED_DELIVERY, w.rider, reason="not_home", **rider_facts(w)
    )


def disputed_at_door(w: World, **kwargs: bool) -> Order:
    return move(w, at_door(w, **kwargs), S.DISPUTED, escrow.SYSTEM, reason="otp_locked")


def disputed_after_completion(w: World) -> Order:
    return move(w, completed(w, prepaid=True), S.DISPUTED, w.buyer, reason="item damaged")


def return_requested(w: World) -> Order:
    return move(w, completed(w, prepaid=True), S.RETURN_REQUESTED, w.buyer)


# --- Placing and routing (T1, T2, T4, T5) --------------------------------------------------------


class TestPlacingAndPaying:
    def test_cod_goes_straight_to_cod_pending_t2(self, world: World) -> None:
        order = place(world, PaymentMethod.COD)
        assert order.status is S.COD_PENDING
        assert [(e.from_status, e.to_status, e.transition) for e in order.events] == [
            (None, S.PLACED, None),
            (S.PLACED, S.COD_PENDING, "T2"),
        ]
        assert held(world, order) == 0
        assert_consistent(world, order)

    def test_prepaid_waits_for_payment_t1_then_is_held_t4(self, world: World) -> None:
        order = place(world, PaymentMethod.KHALTI)
        assert order.status is S.PAYMENT_PENDING
        move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=TOTAL)
        assert held(world, order) == TOTAL

    def test_t4_refuses_a_payment_for_the_wrong_amount(self, world: World) -> None:
        order = place(world, PaymentMethod.ESEWA)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.PAID_HELD, escrow.SYSTEM, payment_verified_paisa=TOTAL - 1)
        assert held(world, order) == 0

    def test_high_risk_cod_takes_a_deposit_t1_t5(self, world: World) -> None:
        order = place(world, PaymentMethod.COD, risk=RiskLevel.HIGH)
        assert order.status is S.PAYMENT_PENDING
        move(world, order, S.COD_PENDING, escrow.SYSTEM, payment_verified_paisa=DEPOSIT)
        assert held(world, order) == DEPOSIT

    def test_placing_does_not_take_stock_but_escrow_cancel_returns_it(self, world: World) -> None:
        # Stock is reserved by checkout before escrow creates the orders; cancelling gives it back.
        before = world.stock()
        order = place(world, PaymentMethod.COD)
        move(world, order, S.CANCELLED, world.buyer)
        assert world.stock() == before + QTY


# --- Cancelling and refunding before shipping (T3, T6, T8, T10, T10b) ---------------------------


class TestBeforeShipping:
    def test_t3_cancel_while_placed(self, world: World) -> None:
        order = place(world, PaymentMethod.COD)
        order.status = S.PLACED  # test-only: hold an order in PLACED, which routing skips past
        world.session.commit()
        move(world, order, S.CANCELLED, world.buyer)

    def test_t6_buyer_abandons_payment(self, world: World) -> None:
        move(world, place(world, PaymentMethod.ESEWA), S.CANCELLED, world.buyer)

    def test_t6_gateway_failure_cancels(self, world: World) -> None:
        order = place(world, PaymentMethod.ESEWA)
        move(world, order, S.CANCELLED, escrow.SYSTEM, reason="cancelled_by_buyer")

    def test_t8_refund_while_paid_held(self, world: World) -> None:
        order = move(world, paid_held(world), S.REFUNDED, world.buyer)
        bal = escrow.balances(world.session, order.id)
        assert bal[A.ESCROW] == 0 and bal[A.BUYER] == 0  # all of it went back

    def test_t10_cancel_cod_with_nothing_held(self, world: World) -> None:
        move(world, cod_pending(world), S.CANCELLED, world.seller)

    def test_t10_refuses_when_a_deposit_is_held(self, world: World) -> None:
        with pytest.raises(escrow.GuardFailedError):
            move(world, cod_pending(world, deposit=True), S.CANCELLED, world.buyer)

    def test_t10b_refunds_the_deposit(self, world: World) -> None:
        order = move(world, cod_pending(world, deposit=True), S.REFUNDED, world.admin)
        assert escrow.balances(world.session, order.id)[A.BUYER] == 0

    def test_t10b_refuses_when_nothing_is_held(self, world: World) -> None:
        with pytest.raises(escrow.GuardFailedError):
            move(world, cod_pending(world), S.REFUNDED, world.buyer)


# --- Shipping and delivery (T7, T9, T11 to T18) -------------------------------------------------


class TestDelivery:
    def test_t7_ship_prepaid_needs_a_rider(self, world: World) -> None:
        order = paid_held(world)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.SHIPPED, world.seller)
        move(world, order, S.SHIPPED, world.seller, **rider_facts(world))

    def test_t9_ship_cod(self, world: World) -> None:
        move(world, cod_pending(world), S.SHIPPED, world.seller, **rider_facts(world))

    def test_t11_only_the_assigned_rider_reaches_the_door(self, world: World) -> None:
        order = shipped(world)
        other = escrow.Actor(ActorRole.RIDER, uuid.uuid4())
        with pytest.raises(escrow.TransitionForbiddenError):
            move(world, order, S.DELIVERED_AWAITING_OTP, other, **rider_facts(world))
        move(world, order, S.DELIVERED_AWAITING_OTP, world.rider, **rider_facts(world))

    def test_t12_failed_delivery_needs_a_reason(self, world: World) -> None:
        order = shipped(world)
        with pytest.raises(escrow.ReasonRequiredError):
            move(world, order, S.FAILED_DELIVERY, world.rider, **rider_facts(world))
        move(world, order, S.FAILED_DELIVERY, world.rider, reason="refused", **rider_facts(world))

    def test_t13_prepaid_release_pays_seller_and_platform(self, world: World) -> None:
        order = completed(world, prepaid=True)
        bal = escrow.balances(world.session, order.id)
        assert bal[A.ESCROW] == 0
        assert bal[A.PLATFORM] == 25_500  # 5% of Rs 5,100
        assert bal[A.SELLER] == TOTAL - 25_500
        assert order.completed_at is not None

    def test_t13_cod_records_cash_then_pays_out(self, world: World) -> None:
        order = completed(world)
        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == -TOTAL
        assert bal[A.COD_COLLECTED] == 0
        assert bal[A.SELLER] + bal[A.PLATFORM] == TOTAL
        reasons = [e.reason for e in escrow.ledger_entries(world.session, order.id)]
        assert reasons.count("cod_collected") == 2 and "escrow_released" in reasons

    def test_t13_cod_with_deposit_counts_the_deposit(self, world: World) -> None:
        order = completed(world, deposit=True)
        bal = escrow.balances(world.session, order.id)
        assert bal[A.ESCROW] == 0 and bal[A.BUYER] == -TOTAL
        assert bal[A.SELLER] + bal[A.PLATFORM] == TOTAL

    def test_t13_needs_the_otp_and_for_cod_the_cash(self, world: World) -> None:
        order = at_door(world)
        with pytest.raises(escrow.GuardFailedError):
            move(
                world,
                order,
                S.COMPLETED,
                world.rider,
                cod_cash_collected=True,
                **rider_facts(world),
            )
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.COMPLETED, world.rider, otp_verified=True, **rider_facts(world))

    def test_t14_buyer_not_home_at_the_door(self, world: World) -> None:
        move(
            world,
            at_door(world),
            S.FAILED_DELIVERY,
            world.rider,
            reason="not_home",
            **rider_facts(world),
        )

    def test_t15_otp_lockout_opens_a_dispute(self, world: World) -> None:
        disputed_at_door(world)

    def test_t16_reattempt_is_limited(self, world: World) -> None:
        order = failed(world)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.SHIPPED, world.seller, delivery_attempts=3)
        move(world, order, S.SHIPPED, world.seller, delivery_attempts=1)

    def test_t17_refund_after_failed_prepaid_delivery(self, world: World) -> None:
        before = world.stock()
        order = failed(world, prepaid=True)
        move(world, order, S.REFUNDED, world.admin)
        assert world.stock() == before + QTY

    def test_t18_cancel_after_failed_cod_delivery(self, world: World) -> None:
        order = failed(world)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.REFUNDED, escrow.SYSTEM)  # T17 needs money held
        move(world, order, S.CANCELLED, escrow.SYSTEM)


# --- After completion (T19 to T25) ---------------------------------------------------------------


class TestAfterCompletion:
    def test_t19_return_within_the_window(self, world: World) -> None:
        return_requested(world)

    def test_t19_refused_after_the_window(self, world: World) -> None:
        order = completed(world, prepaid=True)
        late = datetime.now(UTC) + timedelta(days=8)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.RETURN_REQUESTED, world.buyer, now=late)

    def test_t20_dispute_after_completion(self, world: World) -> None:
        disputed_after_completion(world)

    def test_t21_return_received_reverses_seller_and_commission(self, world: World) -> None:
        order = return_requested(world)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.REFUNDED, world.seller)
        move(world, order, S.REFUNDED, world.seller, item_received=True)
        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == 0 and bal[A.SELLER] == 0 and bal[A.PLATFORM] == 0

    def test_t22_return_rejected_needs_a_reason(self, world: World) -> None:
        order = return_requested(world)
        with pytest.raises(escrow.ReasonRequiredError):
            move(world, order, S.COMPLETED, world.seller)
        move(world, order, S.COMPLETED, world.seller, reason="worn, not faulty")

    def test_t23_seller_contests_the_return(self, world: World) -> None:
        move(world, return_requested(world), S.DISPUTED, world.seller, reason="sent the right size")

    def test_t24_admin_refunds_from_escrow(self, world: World) -> None:
        order = disputed_at_door(world, prepaid=True)
        assert held(world, order) == TOTAL
        move(world, order, S.REFUNDED, world.admin, reason="buyer never got it")
        assert escrow.balances(world.session, order.id)[A.BUYER] == 0

    def test_t24_admin_refunds_after_completion(self, world: World) -> None:
        order = disputed_after_completion(world)
        move(world, order, S.REFUNDED, world.admin, reason="damaged on arrival")
        bal = escrow.balances(world.session, order.id)
        assert bal[A.BUYER] == 0 and bal[A.SELLER] == 0

    def test_t25_admin_releases_held_money(self, world: World) -> None:
        order = disputed_at_door(world, prepaid=True)
        move(world, order, S.COMPLETED, world.admin, reason="rider photo proves delivery")
        bal = escrow.balances(world.session, order.id)
        assert bal[A.ESCROW] == 0 and bal[A.SELLER] + bal[A.PLATFORM] == TOTAL

    def test_t25_on_cod_at_the_door_records_the_cash_and_releases_it(self, world: World) -> None:
        order = disputed_at_door(world)
        with pytest.raises(escrow.GuardFailedError):
            move(world, order, S.COMPLETED, world.admin, reason="buyer has the parcel")
        move(
            world,
            order,
            S.COMPLETED,
            world.admin,
            reason="buyer has the parcel",
            cod_cash_collected=True,
        )
        bal = escrow.balances(world.session, order.id)
        assert bal[A.ESCROW] == 0 and bal[A.COD_COLLECTED] == 0
        assert bal[A.SELLER] + bal[A.PLATFORM] == TOTAL
        assert escrow.invariant_violations(world.session, order.id) == []

    def test_t24_on_cod_at_the_door_refunds_only_what_was_held(self, world: World) -> None:
        order = disputed_at_door(world)
        move(world, order, S.REFUNDED, world.admin, reason="buyer never got it")
        bal = escrow.balances(world.session, order.id)
        assert bal[A.SELLER] == 0 and bal[A.ESCROW] == 0
        assert escrow.invariant_violations(world.session, order.id) == []

    def test_t25_after_completion_moves_no_money(self, world: World) -> None:
        order = disputed_after_completion(world)
        before = escrow.balances(world.session, order.id)
        move(world, order, S.COMPLETED, world.admin, reason="no fault found")
        assert escrow.balances(world.session, order.id) == before


# --- Rules for every transition ------------------------------------------------------------------


class TestRules:
    def test_illegal_transition_is_rejected_and_writes_nothing(self, world: World) -> None:
        order = cod_pending(world)
        events = len(order.events)
        with pytest.raises(escrow.IllegalTransitionError):
            move(world, order, S.COMPLETED, world.admin)
        world.session.expire_all()
        assert world.session.get(Order, order.id).status is S.COD_PENDING  # type: ignore[union-attr]
        assert len(world.session.get(Order, order.id).events) == events  # type: ignore[union-attr]

    def test_terminal_states_reject_everything(self, world: World) -> None:
        order = move(world, cod_pending(world), S.CANCELLED, world.buyer)
        for target in OrderStatus:
            with pytest.raises(escrow.IllegalTransitionError):
                move(world, order, target, world.admin)

    def test_a_role_not_in_the_table_is_forbidden(self, world: World) -> None:
        order = cod_pending(world)
        with pytest.raises(escrow.TransitionForbiddenError):
            move(world, order, S.SHIPPED, world.buyer, **rider_facts(world))

    def test_another_buyer_or_seller_cannot_act_on_the_order(self, world: World) -> None:
        order = cod_pending(world)
        stranger_buyer = escrow.Actor(ActorRole.BUYER, uuid.uuid4())
        stranger_seller = escrow.Actor(ActorRole.SELLER, uuid.uuid4())
        with pytest.raises(escrow.TransitionForbiddenError):
            move(world, order, S.CANCELLED, stranger_buyer)
        with pytest.raises(escrow.TransitionForbiddenError):
            move(world, order, S.SHIPPED, stranger_seller, **rider_facts(world))

    def test_repeating_an_idempotency_key_writes_nothing_new(self, world: World) -> None:
        order = place(world, PaymentMethod.ESEWA)
        for _ in range(3):
            escrow.transition(
                world.session,
                order.id,
                S.PAID_HELD,
                actor=escrow.SYSTEM,
                idempotency_key="esewa:TXN-1",
                facts=escrow.Facts(payment_verified_paisa=TOTAL),
            )
        entries = escrow.ledger_entries(world.session, order.id)
        assert len(entries) == 2  # one debit, one credit
        assert held(world, order) == TOTAL
        assert_consistent(world, order)

    def test_every_transition_writes_an_audit_row(self, world: World) -> None:
        order = completed(world, prepaid=True)
        world.session.expire_all()
        events = world.session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id)
            .order_by(OrderEvent.created_at)
        ).all()
        assert [e.transition for e in events] == [None, "T1", "T4", "T7", "T11", "T13"]
        assert {e.actor_role for e in events} >= {
            ActorRole.SYSTEM,
            ActorRole.SELLER,
            ActorRole.RIDER,
        }

    @pytest.mark.parametrize("table", ["ledger_entries", "order_events"])
    @pytest.mark.parametrize("statement", ["UPDATE {t} SET created_at = now()", "DELETE FROM {t}"])
    def test_ledger_and_audit_trail_are_append_only(
        self, world: World, table: str, statement: str
    ) -> None:
        completed(world, prepaid=True)
        with pytest.raises(DBAPIError, match="append-only"), world.session.begin_nested():
            world.session.execute(text(statement.format(t=table)))

    def test_ledger_rejects_a_duplicate_leg(self, world: World) -> None:
        order = paid_held(world)
        entry = escrow.ledger_entries(world.session, order.id)[0]
        with pytest.raises(DBAPIError), world.session.begin_nested():
            world.session.add(
                LedgerEntry(
                    order_id=order.id,
                    posting_id=uuid.uuid4(),
                    account=entry.account,
                    direction=entry.direction,
                    amount_paisa=entry.amount_paisa,
                    reason="duplicate",
                    idempotency_key=entry.idempotency_key,
                )
            )
            world.session.flush()


# --- Random walks: invariants hold on every path ------------------------------------------------


def _facts_for(order: Order, rule: machine.Transition, w: World) -> dict[str, object]:
    facts: dict[str, object] = {"rider_id": w.rider.user_id}
    if rule.id == "T4":
        facts["payment_verified_paisa"] = order.total_paisa
    if rule.id == "T5":
        facts["payment_verified_paisa"] = order.deposit_paisa
    if rule.id == "T13":
        facts.update(otp_verified=True, cod_cash_collected=True)
    if rule.id == "T21":
        facts["item_received"] = True
    return facts


def _actor_for(rule: machine.Transition, w: World) -> escrow.Actor:
    by_role = {
        ActorRole.SYSTEM: escrow.SYSTEM,
        ActorRole.ADMIN: w.admin,
        ActorRole.SELLER: w.seller,
        ActorRole.RIDER: w.rider,
        ActorRole.BUYER: w.buyer,
    }
    return by_role[sorted(rule.actors)[0]]


@pytest.mark.parametrize("seed", range(12))
def test_random_walks_keep_the_ledger_consistent(world: World, seed: int) -> None:
    """Walk the machine at random from each way of placing an order; check after every step."""
    rng = random.Random(seed)  # noqa: S311 - reproducible test paths, not security
    method, risk = rng.choice(
        [
            (PaymentMethod.COD, RiskLevel.MEDIUM),
            (PaymentMethod.COD, RiskLevel.HIGH),
            (PaymentMethod.ESEWA, None),
        ]
    )
    order = place(world, method, risk=risk or RiskLevel.MEDIUM)
    for _ in range(12):
        options = [t for t in machine.TRANSITIONS if t.source is order.status]
        if not options:
            break
        rng.shuffle(options)
        for rule in options:
            try:
                order = escrow.transition(
                    world.session,
                    order.id,
                    rule.target,
                    actor=_actor_for(rule, world),
                    idempotency_key=f"walk-{seed}-{uuid.uuid4()}",
                    reason="random walk",
                    facts=escrow.Facts(**_facts_for(order, rule, world)),  # type: ignore[arg-type]
                )
                break
            except escrow.GuardFailedError:
                continue  # e.g. T10 while a deposit is held; try another exit
        assert_consistent(world, order)
    if order.status in machine.TERMINAL or order.status is S.COMPLETED:
        assert held(world, order) == 0


# --- The invariant checker itself must catch broken money ----------------------------------------


def _plant(w: World, order: Order, *legs: tuple[LedgerAccount, str, int]) -> None:
    """Insert raw ledger rows (one posting), bypassing escrow, to simulate a bug."""
    posting = uuid.uuid4()
    for account, direction, amount in legs:
        w.session.add(
            LedgerEntry(
                order_id=order.id,
                posting_id=posting,
                account=account,
                direction=direction,
                amount_paisa=amount,
                reason="planted",
                idempotency_key=f"planted-{uuid.uuid4()}",
            )
        )
    w.session.flush()


class TestInvariantChecker:
    def test_unbalanced_posting(self, world: World) -> None:
        order = cod_pending(world)
        _plant(world, order, (A.BUYER, "debit", 100), (A.ESCROW, "credit", 90))
        problems = escrow.invariant_violations(world.session, order.id)
        assert any("does not balance" in p for p in problems)

    def test_money_left_in_escrow_after_completion(self, world: World) -> None:
        order = completed(world, prepaid=True)
        _plant(world, order, (A.BUYER, "debit", 500), (A.ESCROW, "credit", 500))
        assert any(
            "escrow holds" in p for p in escrow.invariant_violations(world.session, order.id)
        )

    def test_paid_held_without_the_total(self, world: World) -> None:
        order = paid_held(world)
        _plant(world, order, (A.ESCROW, "debit", 1), (A.BUYER, "credit", 1))
        problems = escrow.invariant_violations(world.session, order.id)
        assert "escrow does not hold the order total in PAID_HELD" in problems

    def test_cod_pending_with_unexpected_money(self, world: World) -> None:
        order = cod_pending(world)
        _plant(world, order, (A.BUYER, "debit", 1), (A.ESCROW, "credit", 1))
        problems = escrow.invariant_violations(world.session, order.id)
        assert "escrow does not hold the deposit in COD_PENDING" in problems

    def test_cancelled_order_with_entries_and_buyer_overpaid(self, world: World) -> None:
        order = move(world, cod_pending(world), S.CANCELLED, world.buyer)
        _plant(world, order, (A.PLATFORM, "debit", 50), (A.BUYER, "credit", 50))
        problems = escrow.invariant_violations(world.session, order.id)
        assert "a cancelled order has ledger entries" in problems
        assert "platform is negative" in problems
        assert "the buyer got back more than they paid" in problems

    def test_cash_collected_but_not_paid_out(self, world: World) -> None:
        order = cod_pending(world)
        _plant(world, order, (A.BUYER, "debit", 70), (A.COD_COLLECTED, "credit", 70))
        problems = escrow.invariant_violations(world.session, order.id)
        assert "cash on delivery was collected but not paid out" in problems

    def test_unknown_order(self, world: World) -> None:
        with pytest.raises(escrow.OrderNotFoundError):
            escrow.invariant_violations(world.session, uuid.uuid4())
        with pytest.raises(escrow.OrderNotFoundError):
            escrow.transition(
                world.session, uuid.uuid4(), S.CANCELLED, actor=world.admin, idempotency_key="x-1"
            )
