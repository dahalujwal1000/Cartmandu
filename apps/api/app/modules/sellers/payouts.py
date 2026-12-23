"""The payouts page (ADR 0010, point 8): what a seller has earned, what is ready to be paid out,
and what a buyer can still get back, with the day on which that ends."""

import csv
import io
import uuid
from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from typing import Literal

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.escrow import deadlines, payouts
from app.modules.sellers.schemas import PayoutEntry, PayoutHold, SellerPayouts

PAGE_SIZE = 50
STATEMENT_STEP = 1_000
STATEMENT_COLUMNS = ("date", "order", "what", "order_npr", "commission_npr", "to_you_npr")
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


def statement(session: Session, seller_id: uuid.UUID) -> str:
    """The whole history as CSV, newest first, for the seller's own books. The last column adds up
    to the balance. Dates are Kathmandu days."""
    lines: list[payouts.SellerPosting] = []
    while True:
        more, count = payouts.postings(session, seller_id, limit=STATEMENT_STEP, offset=len(lines))
        lines += more
        if not more or len(lines) >= count:
            break
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(STATEMENT_COLUMNS)
    writer.writerows(
        (
            deadlines.day_of(line.at).isoformat(),
            line.order_number,
            KINDS.get(line.reason, "other"),
            _rupees(line.gross_paisa),
            _rupees(line.commission_paisa),
            _rupees(line.net_paisa),
        )
        for line in lines
    )
    return "\ufeff" + out.getvalue()  # the mark tells Excel that it is UTF-8


def _rupees(paisa: int) -> str:
    return f"{Decimal(paisa) / 100:.2f}"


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
