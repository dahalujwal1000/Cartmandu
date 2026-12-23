"""
Give the demo shops a past (`make demo-history YES=1`): twelve weeks of finished orders, so that
shop records, best sellers, sales graphs, payouts, forecasts and the money check have something to
show. Everything in it is SYNTHETIC. No reviews are made: the shop never shows invented ones
(ADR 0014).

The orders go through `escrow.service` like any other, so the ledger, the audit trail and all rules
hold. Only the clock is set back, and two things are switched off while the script runs: messages
(nobody wants hundreds of them) and putting stock back (today's stock is left as it is).

The ledger and the audit trail are append-only, so these orders cannot be deleted again. That is
why this is not part of `make seed`, needs YES=1, and is never run by a deploy. A second run adds
nothing.

Rules, all from one fixed seed, so every run on the same catalogue gives the same history:
- 25 sample buyers, `sample01.buyer@example.com` and so on, with the password of the other demo
  accounts, made-up names and one public landmark as address.
- Each verified shop gets 18 to 42 orders of its own products, spread over 84 days: more on
  Saturdays (x 1.6) and slowly growing (x 0.7 at the start, x 1.3 at the end). A few products of a
  shop sell most of it (weight 1 / rank).
- A shop joined 20 to 300 days before that, if its account is not older; the buyers one day.
- All are cash on delivery, 1 item (75 %) or 2. The price is today's.
- 4 % are cancelled by the shop before sending and 3 % by the buyer. 5 % need a second delivery.
  5 % arrive after the promised day. The fourth shop is a weak one: 12 % cancelled, 20 % late.
- Parcels leave between 8 and 19 o'clock and arrive between 12 and 19, Kathmandu time.
- Each order comes with 2 to 9 views of its product a day, on the day itself and the three days
  before, and with two cart adds, so that seller analytics has something to compare.
- What would not have ended by now is left out, so the last days look quieter than they were.
"""

from __future__ import annotations

import os
import random
import sys
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import patch

from sqlalchemy import event, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

from app.core.db import get_sessionmaker  # noqa: E402
from app.modules import load_models  # noqa: E402
from app.modules.analytics.models import CartAddDay, ProductViewDay  # noqa: E402
from app.modules.catalog import service as catalog_service  # noqa: E402
from app.modules.catalog.models import Offer  # noqa: E402
from app.modules.escrow import deadlines  # noqa: E402
from app.modules.escrow import service as escrow  # noqa: E402
from app.modules.notifications import service as notifications  # noqa: E402
from app.modules.users import service as users_service  # noqa: E402
from app.modules.users.models import User  # noqa: E402


load_models()  # orders point to tables of modules that are not imported here

SEED = 20261223
DAYS = 84
BUYERS = 25
ORDERS_PER_SHOP = (18, 42)
SATURDAY, SATURDAY_RUSH = 5, 1.6
GROWTH = (0.7, 1.3)
WEAK_SHOP = 3
BUYER_CANCELS, SECOND_TRIPS = 0.03, 0.05
ONE_DAY = timedelta(days=1)
VISIT_DAYS, VIEWS_A_DAY, CARTS = 4, (2, 9), 2
FIRST_NAMES = ("Asha", "Bikash", "Chandra", "Dipa", "Gita", "Hari", "Kiran", "Laxmi")
LAST_NAMES = ("Gurung", "Karki", "Maharjan", "Rai", "Sharma", "Tamang", "Thapa")
ADDRESS = {
    "phone": "9800000001",  # the unassigned demo range
    "province": "Bagmati",
    "district": "Lalitpur",
    "municipality": "Lalitpur Metropolitan City",
    "ward": 3,
    "tole": "Pulchowk",
    "landmark": "Opposite the engineering campus gate",
}
DEFAULT_PASSWORD = "cartmandu-demo"
S = escrow.OrderStatus
Role = escrow.ActorRole


class Clock:
    """The moment that is being told. Each row is written a second after the one before it."""

    def __init__(self, now: datetime) -> None:
        self.now = now

    def tick(self) -> datetime:
        self.now += timedelta(seconds=1)
        return self.now


@dataclass(frozen=True)
class Shop:
    id: uuid.UUID
    district: str
    offers: list[catalog_service.OfferInfo]
    cancels: float
    late: float


@contextmanager
def set_back(session: Session, clock: Clock) -> Iterator[None]:
    """New and changed rows carry the clock's time instead of the real one."""

    def stamp(session: Session, *_: Any) -> None:
        for row in session.new:
            if getattr(row, "created_at", clock) is None:
                row.created_at = clock.tick()
        for row in [*session.new, *session.dirty]:
            if hasattr(row, "updated_at"):
                row.updated_at = clock.now

    event.listen(session, "before_flush", stamp)
    try:
        with (
            patch.object(notifications, "order_changed", lambda *_: []),
            patch.object(catalog_service, "release_stock", lambda *_: None),
        ):
            yield
    finally:
        event.remove(session, "before_flush", stamp)


def sample_buyers(session: Session, password: str) -> list[tuple[uuid.UUID, str]]:
    found = []
    for n in range(BUYERS):
        email = f"sample{n + 1:02d}.buyer@example.com"
        name = f"{FIRST_NAMES[n % len(FIRST_NAMES)]} {LAST_NAMES[n % len(LAST_NAMES)]}"
        buyer = users_service.find_by_email(
            session, email
        ) or users_service.create_user(
            session,
            email=email,
            password=password,
            full_name=name,
            role=users_service.UserRole.BUYER,
        )
        session.flush()
        found.append((buyer.id, name))
    return found


def joined_by(session: Session, user_id: uuid.UUID, day: datetime) -> None:
    """Nobody ordered or sold anything before they had an account."""
    user = session.get_one(User, user_id)
    user.created_at = min(user.created_at, day)


def shops(session: Session) -> list[Shop]:
    """Verified shops that sell something for cash on delivery, always in the same order."""
    rows = session.execute(
        select(Offer.seller_id, Offer.id).where(Offer.is_active, Offer.cod_available)
    ).all()
    infos = catalog_service.get_offer_infos(session, [offer_id for _, offer_id in rows])
    by_seller: dict[uuid.UUID, list[catalog_service.OfferInfo]] = {}
    for info in sorted(
        infos.values(), key=lambda i: (i.product_slug, str(i.variant_attributes))
    ):
        if info.purchasable:
            by_seller.setdefault(info.seller_id, []).append(info)
    sellers = users_service.get_seller_summaries(session, list(by_seller))
    verified = sorted(
        (s for s in sellers.values() if s.verified), key=lambda s: s.business_name
    )
    return [
        Shop(
            s.user_id,
            s.ships_from_district or "Kathmandu",
            by_seller[s.user_id],
            cancels=0.12 if n == WEAK_SHOP else 0.04,
            late=0.20 if n == WEAK_SHOP else 0.05,
        )
        for n, s in enumerate(verified)
    ]


def moments(rng: random.Random, now: datetime) -> list[datetime]:
    """When this shop's orders were placed: in the day, Kathmandu time, oldest first."""
    days = [now - timedelta(days=DAYS - n) for n in range(DAYS)]
    low, high = GROWTH
    weights = [
        (low + (high - low) * n / DAYS)
        * (SATURDAY_RUSH if deadlines.day_of(day).weekday() == SATURDAY else 1)
        for n, day in enumerate(days)
    ]
    midnight = [
        d.astimezone(catalog_service.KATHMANDU).replace(hour=0, minute=0) for d in days
    ]
    chosen = rng.choices(midnight, weights, k=rng.randint(*ORDERS_PER_SHOP))
    return sorted(
        day + timedelta(minutes=rng.randint(7 * 60, 22 * 60)) for day in chosen
    )


def place(
    session: Session,
    shop: Shop,
    buyer: tuple[uuid.UUID, str],
    key: str,
    clock: Clock,
    rng: random.Random,
) -> escrow.Order:
    item = rng.choices(shop.offers, [1 / (n + 1) for n in range(len(shop.offers))])[0]
    quantity = rng.choices((1, 2), (75, 25))[0]
    today = deadlines.day_of(clock.now)
    new = escrow.NewOrder(
        seller_id=shop.id,
        ships_from_district=shop.district,
        subtotal_paisa=item.price_paisa * quantity,
        delivery_fee_paisa=item.delivery_fee_paisa,
        earliest_date=today + timedelta(days=item.delivery_days_min),
        latest_date=today + timedelta(days=max(item.delivery_days_max, 1)),
        ship_by=deadlines.last_day(clock.now, item.delivery_days_max),
        risk_level=escrow.RiskLevel.LOW,
        items=[
            escrow.NewItem(
                offer_id=item.offer_id,
                product_slug=item.product_slug,
                name_en=item.name_en,
                name_ne=item.name_ne,
                variant_attributes=item.variant_attributes,
                image=item.image.model_dump(mode="json") if item.image else None,
                unit_price_paisa=item.price_paisa,
                quantity=quantity,
            )
        ],
    )
    buyer_id, name = buyer
    checkout = escrow.create_checkout(
        session,
        escrow.NewCheckout(
            buyer_id=buyer_id,
            guest_token_hash=None,
            idempotency_key=key,
            address={"recipient_name": name, **ADDRESS},
            payment_method=escrow.PaymentMethod.COD,
            orders=[new],
        ),
    )
    return checkout.orders[0]


def at(day: date, first_hour: int, last_hour: int, rng: random.Random) -> datetime:
    """Some moment of that day in Kathmandu, from the first hour until the last one is over."""
    clock_time = time(rng.randint(first_hour, last_hour), rng.randint(0, 59))
    return datetime.combine(day, clock_time, catalog_service.KATHMANDU)


Step = tuple[datetime, escrow.OrderStatus, escrow.Actor, dict[str, Any]]


def steps(
    order: escrow.Order, shop: Shop, rider: uuid.UUID, rng: random.Random
) -> list[Step]:
    """What happened to the order after it was placed: (when, the new state, who did it, the
    facts and the reason)."""
    by_shop = escrow.Actor(Role.SELLER, shop.id)
    placed = order.created_at
    today, tomorrow = deadlines.day_of(placed), deadlines.day_of(placed) + ONE_DAY
    fate = rng.random()
    if fate < shop.cancels:
        why = {"reason": "Out of stock"}
        return [(at(tomorrow, 9, 17, rng), S.CANCELLED, by_shop, why)]
    if fate < shop.cancels + BUYER_CANCELS:
        by_buyer = escrow.Actor(Role.BUYER, order.buyer_id)
        return [
            (placed + timedelta(minutes=rng.randint(5, 50)), S.CANCELLED, by_buyer, {})
        ]

    placed_early = placed.astimezone(catalog_service.KATHMANDU).hour < 15
    sent = at(today, 17, 18, rng) if placed_early else at(tomorrow, 8, 9, rng)
    arrives = max(order.latest_date - ONE_DAY * rng.randint(0, 1), tomorrow)
    if rng.random() < shop.late:
        arrives = order.latest_date + ONE_DAY * rng.randint(2, 4)
    travelling = {"facts": escrow.Facts(rider_id=rider)}
    found: list[Step] = [(sent, S.SHIPPED, by_shop, travelling)]
    if rng.random() < SECOND_TRIPS:
        nobody = {"facts": escrow.Facts(rider_id=rider), "reason": "Nobody was at home"}
        by_rider = escrow.Actor(Role.RIDER, rider)
        found.append((at(arrives, 12, 18, rng), S.FAILED_DELIVERY, by_rider, nobody))
        arrives += ONE_DAY
        found.append((at(arrives, 8, 9, rng), S.SHIPPED, by_shop, travelling))
    return found + handed_over(at(arrives, 12, 18, rng), rider)


def handed_over(when: datetime, rider: uuid.UUID) -> list[Step]:
    by_rider = escrow.Actor(Role.RIDER, rider)
    at_door = escrow.Facts(rider_id=rider, delivery_attempts=1)
    paid = escrow.Facts(rider_id=rider, otp_verified=True, cod_cash_collected=True)
    return [
        (when, S.DELIVERED_AWAITING_OTP, by_rider, {"facts": at_door}),
        (when + timedelta(minutes=3), S.COMPLETED, by_rider, {"facts": paid}),
    ]


def count_visits(session: Session, order: escrow.Order, rng: random.Random) -> None:
    """The product page was opened, and the product put in a cart, more often than it was bought."""
    product_id = catalog_service.product_ref(session, order.items[0].product_slug).id
    placed = deadlines.day_of(order.created_at)
    for days_before in range(VISIT_DAYS):
        key = {"product_id": product_id, "day": placed - ONE_DAY * days_before}
        views, adds = rng.randint(*VIEWS_A_DAY), int(days_before < CARTS)
        _add(session, ProductViewDay, key, "views", views)
        _add(session, CartAddDay, {**key, "seller_id": order.seller_id}, "adds", adds)


def _add(
    session: Session, table: Any, key: dict[str, Any], column: str, n: int
) -> None:
    row = insert(table).values(**key, **{column: n})
    total = {column: getattr(table, column) + n}
    session.execute(row.on_conflict_do_update(index_elements=list(key), set_=total))


def make_history(
    session: Session, *, now: datetime, password: str = DEFAULT_PASSWORD
) -> int:
    """Returns how many orders were made; 0 when they are already there."""
    buyers = sample_buyers(session, password)
    riders = users_service.active_rider_ids(session)
    if not riders:
        raise SystemExit("There is no rider yet. Run `make seed` first.")
    planned = []
    for shop in shops(session):
        rng = random.Random(f"{SEED}:{len(shop.offers)}:{shop.offers[0].product_slug}")
        if escrow.find_checkout(session, f"demo-history:{shop.id}:0"):
            continue
        for n, placed in enumerate(moments(rng, now)):
            planned.append((placed, n, shop, rng))
        joined_by(session, shop.id, now - timedelta(days=DAYS + rng.randint(20, 300)))
    for buyer_id, _ in buyers:
        joined_by(session, buyer_id, now - timedelta(days=DAYS + 1))
    made = 0
    for placed, n, shop, rng in sorted(planned, key=lambda order: order[0]):
        buyer = rng.choice(buyers)
        made += _tell(session, shop, rng, buyer, riders[0], placed, n, now)
    session.commit()  # all or nothing
    return made


def _tell(
    session: Session,
    shop: Shop,
    rng: random.Random,
    buyer: tuple[uuid.UUID, str],
    rider: uuid.UUID,
    placed: datetime,
    n: int,
    now: datetime,
) -> int:
    """One order from start to end. Taken back whole if it would not have ended by now."""
    clock = Clock(placed)
    savepoint = session.begin_nested()
    with set_back(session, clock):
        order = place(session, shop, buyer, f"demo-history:{shop.id}:{n}", clock, rng)
        for number, step in enumerate(steps(order, shop, rider, rng)):
            moment, target, actor, more = step
            clock.now = moment
            if clock.now >= now - timedelta(minutes=5):
                savepoint.rollback()
                return 0
            escrow.transition(
                session,
                order.id,
                target,
                actor=actor,
                idempotency_key=f"demo-history:{order.id}:{number}",
                now=clock.now,
                commit=False,
                **more,
            )
        count_visits(session, order, rng)
    savepoint.commit()
    return 1


def main(args: list[str]) -> int:
    if args != ["--yes"]:
        print(
            "This adds about 400 synthetic orders to the shop's past. They cannot be deleted\n"
            "again, because the ledger is append-only. To do it: make demo-history YES=1"
        )
        return 1
    password = os.environ.get("SEED_DEMO_PASSWORD", DEFAULT_PASSWORD)
    with get_sessionmaker()() as session:
        made = make_history(session, now=datetime.now(UTC), password=password)
    print(
        f"Sample orders made: {made}"
        if made
        else "The sample orders are already there."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
