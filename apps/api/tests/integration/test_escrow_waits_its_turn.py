# ruff: noqa: F811 (fixtures shared from test_returns)
"""Two people decide about one order at the same moment: the second one waits for the lock, and
then has to see what the first one did."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Actor, ActorRole, Facts, LedgerEntry, Order, OrderStatus
from tests.integration.test_orders import mock_payments, offers  # noqa: F401 (fixtures)
from tests.integration.test_returns import delivered, returned  # noqa: F401 (fixtures)

S = OrderStatus


def entries(session: Session, order_id: uuid.UUID) -> int:
    count = select(func.count()).select_from(LedgerEntry).where(LedgerEntry.order_id == order_id)
    return session.scalar(count) or 0


def test_a_decision_made_while_this_one_waited_counts(
    client: TestClient, db_session: Session, returned: uuid.UUID
) -> None:
    order = db_session.get(Order, returned)  # what a request reads before it decides
    assert order is not None and order.status is S.RETURN_REQUESTED
    before = entries(db_session, returned)
    by_someone_else: Any = update(Order).where(Order.id == returned).values(status=S.COMPLETED)
    db_session.execute(by_someone_else.execution_options(synchronize_session=False))

    with pytest.raises(escrow_service.IllegalTransitionError):
        escrow_service.transition(
            db_session,
            returned,
            S.REFUNDED,
            actor=Actor(ActorRole.SELLER, order.seller_id),
            idempotency_key=f"t-{uuid.uuid4()}",
            facts=Facts(item_received=True),
        )

    assert entries(db_session, returned) == before  # no money moved a second time
