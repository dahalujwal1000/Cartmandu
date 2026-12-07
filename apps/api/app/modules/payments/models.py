"""Gateway payment attempts. The money itself is tracked by the escrow ledger, not here."""

import enum
import uuid
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, Enum, ForeignKey, Index, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


def _enum_values(enum_cls: type[enum.Enum]) -> list[str]:
    return [member.value for member in enum_cls]


class PaymentPurpose(enum.StrEnum):
    PREPAID = "prepaid"
    DEPOSIT = "deposit"
    REFUND = "refund"


class PaymentStatus(enum.StrEnum):
    INITIATED = "initiated"
    COMPLETED = "completed"
    FAILED = "failed"


class Payment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One attempt to collect (or return) money through a gateway, for one checkout.

    The payment id is the reference sent to the gateway (eSewa transaction_uuid, Khalti
    purchase_order_id), so a callback can always be matched to exactly one attempt.
    """

    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount_paisa > 0", name="amount_positive"),
        # A gateway transaction can confirm only one attempt.
        Index(
            "uq_payments_gateway_txn",
            "gateway",
            "gateway_txn_id",
            unique=True,
            postgresql_where=text("gateway_txn_id IS NOT NULL"),
        ),
    )

    checkout_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("checkouts.id", ondelete="RESTRICT"), index=True
    )
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"))
    gateway: Mapped[str] = mapped_column(String(20))  # esewa, khalti
    mode: Mapped[str] = mapped_column(String(10))  # mock, sandbox
    purpose: Mapped[PaymentPurpose] = mapped_column(
        Enum(PaymentPurpose, name="payment_purpose", values_callable=_enum_values)
    )
    status: Mapped[PaymentStatus] = mapped_column(
        Enum(PaymentStatus, name="payment_status", values_callable=_enum_values)
    )
    amount_paisa: Mapped[int] = mapped_column(BigInteger)
    gateway_txn_id: Mapped[str | None] = mapped_column(String(100))
    failure_reason: Mapped[str | None] = mapped_column(String(100))
    # What the gateway said, minus anything secret. Kept for disputes and the report.
    raw_response: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
