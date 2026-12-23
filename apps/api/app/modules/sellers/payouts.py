"""The payouts page (ADR 0010, point 8): what a seller has earned, what is ready to be paid out,
and what a buyer can still get back, with the day on which that ends."""

import uuid
from collections.abc import Sequence
from datetime import date
from typing import Literal

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.escrow import payouts
from app.modules.sellers.schemas import PayoutEntry, PayoutHold, SellerPayouts

PAGE_SIZE = 50
Kind = Literal["released", "refunded_after_completion", "other"]
KINDS: dict[str, Kind] = {
    "escrow_released": "released",
    "refund_after_completion": "refunded_after_completion",
}


def page(session: Session, seller_id: uuid.UUID, *, offset: int) -> SellerPayouts:
    money = payouts.money(session, seller_id)
    holds = payouts.on_hold(session, seller_id)
    entries, count = payouts.postings(session, seller_id, limit=PAGE_SIZE, offset=offset)
    waiting = sum(hold.paisa for hold in holds)
    held = {hold.order_id: hold for hold in holds}
    return SellerPayouts(
        balance_paisa=money.balance_paisa,
        ready_paisa=money.balance_paisa - waiting,
        on_hold_paisa=waiting,
        holds=_by_day(holds),
        released_paisa=money.released_paisa,
        clawed_back_paisa=money.clawed_back_paisa,
        commission_paisa=money.commission_paisa,
        commission_bps=get_settings().platform_commission_bps,
        held_paisa=money.held_paisa,
        entries=[_entry(e, held.get(e.order_id)) for e in entries],
        total=count,
        next_offset=offset + PAGE_SIZE if offset + PAGE_SIZE < count else None,
    )


def _entry(posting: payouts.SellerPosting, hold: payouts.Hold | None) -> PayoutEntry:
    return PayoutEntry(
        at=posting.at,
        order_id=posting.order_id,
        order_number=posting.order_number,
        kind=KINDS.get(posting.reason, "other"),
        gross_paisa=posting.gross_paisa,
        commission_paisa=posting.commission_paisa,
        net_paisa=posting.net_paisa,
        on_hold=hold.why if hold else None,
        free_on=hold.free_on if hold else None,
    )


def _by_day(holds: Sequence[payouts.Hold]) -> list[PayoutHold]:
    """Soonest first; what waits for a decision has no day and comes last."""
    days: dict[date | None, list[int]] = {}
    for hold in holds:
        days.setdefault(hold.free_on, []).append(hold.paisa)
    return [
        PayoutHold(day=day, paisa=sum(amounts), orders=len(amounts))
        for day, amounts in sorted(days.items(), key=lambda item: item[0] or date.max)
    ]
