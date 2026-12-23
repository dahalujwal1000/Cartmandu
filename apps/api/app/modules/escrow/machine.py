"""The order state machine as one allow-list: docs/state-machines.md section 4, row for row.

Pure data and lookups, no database. Anything not listed here is illegal.
"""

from dataclasses import dataclass

from app.modules.escrow.models import ActorRole, OrderStatus

S = OrderStatus
R = ActorRole


@dataclass(frozen=True)
class Transition:
    id: str
    source: OrderStatus
    target: OrderStatus
    actors: frozenset[ActorRole]
    needs_reason: bool = False


def _t(
    tid: str, source: OrderStatus, target: OrderStatus, *actors: ActorRole, reason: bool = False
) -> Transition:
    return Transition(tid, source, target, frozenset(actors), reason)


TRANSITIONS: tuple[Transition, ...] = (
    _t("T1", S.PLACED, S.PAYMENT_PENDING, R.SYSTEM),
    _t("T2", S.PLACED, S.COD_PENDING, R.SYSTEM),
    _t("T3", S.PLACED, S.CANCELLED, R.BUYER, R.ADMIN),
    _t("T4", S.PAYMENT_PENDING, S.PAID_HELD, R.SYSTEM),
    _t("T5", S.PAYMENT_PENDING, S.COD_PENDING, R.SYSTEM),
    _t("T6", S.PAYMENT_PENDING, S.CANCELLED, R.BUYER, R.SYSTEM),
    _t("T7", S.PAID_HELD, S.SHIPPED, R.SELLER),
    _t("T8", S.PAID_HELD, S.REFUNDED, R.BUYER, R.SELLER, R.ADMIN, R.SYSTEM),
    _t("T9", S.COD_PENDING, S.SHIPPED, R.SELLER),
    _t("T10", S.COD_PENDING, S.CANCELLED, R.BUYER, R.SELLER, R.ADMIN, R.SYSTEM),
    _t("T10b", S.COD_PENDING, S.REFUNDED, R.BUYER, R.SELLER, R.ADMIN, R.SYSTEM),
    _t("T11", S.SHIPPED, S.DELIVERED_AWAITING_OTP, R.RIDER),
    _t("T12", S.SHIPPED, S.FAILED_DELIVERY, R.RIDER, reason=True),
    _t("T13", S.DELIVERED_AWAITING_OTP, S.COMPLETED, R.RIDER),
    _t("T14", S.DELIVERED_AWAITING_OTP, S.FAILED_DELIVERY, R.RIDER, reason=True),
    _t("T15", S.DELIVERED_AWAITING_OTP, S.DISPUTED, R.SYSTEM),
    _t("T16", S.FAILED_DELIVERY, S.SHIPPED, R.SELLER, R.ADMIN),
    _t("T17", S.FAILED_DELIVERY, S.REFUNDED, R.SELLER, R.ADMIN, R.SYSTEM),
    _t("T18", S.FAILED_DELIVERY, S.CANCELLED, R.SELLER, R.ADMIN, R.SYSTEM),
    _t("T19", S.COMPLETED, S.RETURN_REQUESTED, R.BUYER),
    _t("T20", S.COMPLETED, S.DISPUTED, R.BUYER),
    _t("T21", S.RETURN_REQUESTED, S.REFUNDED, R.SELLER, R.ADMIN),
    _t("T22", S.RETURN_REQUESTED, S.COMPLETED, R.SELLER, R.ADMIN, reason=True),
    _t("T23", S.RETURN_REQUESTED, S.DISPUTED, R.SELLER, reason=True),
    _t("T24", S.DISPUTED, S.REFUNDED, R.ADMIN, reason=True),
    _t("T25", S.DISPUTED, S.COMPLETED, R.ADMIN, reason=True),
)

TERMINAL: frozenset[OrderStatus] = frozenset({S.REFUNDED, S.CANCELLED})

# Several source/target pairs have one row each; T10 and T10b share a source but not a target.
_BY_PAIR: dict[tuple[OrderStatus, OrderStatus], Transition] = {
    (t.source, t.target): t for t in TRANSITIONS
}
if len(_BY_PAIR) != len(TRANSITIONS):  # pragma: no cover - fails at import, never at runtime
    raise RuntimeError("two allow-list rows share a source and target")


def find(source: OrderStatus, target: OrderStatus) -> Transition | None:
    """The allow-list row for this move, or None if the move is illegal."""
    return _BY_PAIR.get((source, target))


def targets_from(source: OrderStatus) -> list[OrderStatus]:
    return [t.target for t in TRANSITIONS if t.source is source]
