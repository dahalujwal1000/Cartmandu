"""What was said about an order after delivery, and by which day the shop has to act (ADR 0042).

Reading only. Nothing happens by itself after the shop's last day: from then on the buyer reads
that Cartmandu steps in, and an admin sees that the shop is late.
"""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.escrow import deadlines
from app.modules.escrow.service import OrderStatus
from app.modules.media import evidence
from app.modules.media.schemas import PrivatePhoto
from app.modules.orders.models import IssueKind, OrderIssue
from app.modules.orders.schemas import IssueResponse, ShopAnswer


def of_orders(
    session: Session, order_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[OrderIssue]]:
    """Each order's return and report, the first one first."""
    found: dict[uuid.UUID, list[OrderIssue]] = defaultdict(list)
    if order_ids:
        rows = session.scalars(
            select(OrderIssue)
            .where(OrderIssue.order_id.in_(order_ids))
            .order_by(OrderIssue.created_at)
        )
        for row in rows:
            found[row.order_id].append(row)
    return found


def of_kind(session: Session, order_id: uuid.UUID, kind: IssueKind) -> OrderIssue | None:
    return session.scalar(
        select(OrderIssue).where(OrderIssue.order_id == order_id, OrderIssue.kind == kind)
    )


def answer_by(issue: OrderIssue, status: OrderStatus) -> date | None:
    """The shop's last day to do what everyone waits for. None once it is decided, or when
    Cartmandu decides."""
    if issue.kind is not IssueKind.RETURN or status is not OrderStatus.RETURN_REQUESTED:
        return None
    if issue.accepted_at is not None:
        return deadlines.refund_return_by(issue.accepted_at)
    return deadlines.answer_return_by(issue.created_at)


def response(issue: OrderIssue, status: OrderStatus) -> IssueResponse:
    last_day = answer_by(issue, status)
    return IssueResponse(
        kind=issue.kind,
        reason=issue.reason,
        details=issue.details,
        created_at=issue.created_at,
        photos=_photos(issue.photos),
        accepted_at=issue.accepted_at,
        accept_note=issue.accept_note,
        answer=ShopAnswer(
            text=issue.answer, photos=_photos(issue.answer_photos), at=issue.answered_at
        )
        if issue.answered_at
        else None,
        answer_by=last_day,
        late=deadlines.is_over(last_day, datetime.now(UTC)),
    )


def _photos(ids: Sequence[str]) -> list[PrivatePhoto]:
    return [evidence.photo(uuid.UUID(i)) for i in ids]
