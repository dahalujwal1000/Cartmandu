"""Delivery attempts and their one-time codes (docs/state-machines.md section 6, ADR 0008)."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


def _enum_values(enum_cls: type[enum.Enum]) -> list[str]:
    return [member.value for member in enum_cls]


class TaskStatus(enum.StrEnum):
    ASSIGNED = "assigned"  # seller shipped; rider is on the way
    ARRIVED = "arrived"  # rider at the door; code sent to the buyer
    DELIVERED = "delivered"  # code verified
    FAILED = "failed"  # rider recorded why it could not be delivered
    DISPUTED = "disputed"  # code locked; an admin decides


class FailureReason(enum.StrEnum):
    NOT_HOME = "not_home"
    REFUSED = "refused"
    WRONG_ADDRESS = "wrong_address"
    UNREACHABLE = "unreachable"
    OTHER = "other"
    PROBLEM_FOUND = "problem_found"  # escrow.models.PROBLEM_AT_DOOR


class DoorProblem(enum.StrEnum):
    """What the buyer found when they opened the parcel with the rider (ADR 0044)."""

    WRONG_ITEM = "wrong_item"
    DAMAGED = "damaged"
    MISSING_ITEMS = "missing_items"
    NOT_AS_DESCRIBED = "not_as_described"


class OtpStatus(enum.StrEnum):
    ISSUED = "issued"
    VERIFIED = "verified"
    EXPIRED = "expired"
    LOCKED = "locked"


ACTIVE = (TaskStatus.ASSIGNED, TaskStatus.ARRIVED)


class DeliveryTask(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One attempt by one rider to deliver one order."""

    __tablename__ = "delivery_tasks"
    __table_args__ = (
        UniqueConstraint("order_id", "attempt_no", name="uq_delivery_tasks_order_attempt"),
        Index("ix_delivery_tasks_rider_id_status", "rider_id", "status"),
        CheckConstraint("cod_collected_paisa >= 0", name="cod_collected_not_negative"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="RESTRICT"), index=True
    )
    rider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    attempt_no: Mapped[int] = mapped_column(Integer)
    status: Mapped[TaskStatus] = mapped_column(
        Enum(TaskStatus, name="delivery_task_status", values_callable=_enum_values)
    )
    failure_reason: Mapped[FailureReason | None] = mapped_column(
        Enum(FailureReason, name="delivery_failure_reason", values_callable=_enum_values)
    )
    failure_note: Mapped[str | None] = mapped_column(String(300))
    # While this is set the code does not work: the parcel goes back, or the buyer takes it back.
    problem: Mapped[DoorProblem | None] = mapped_column(
        Enum(
            DoorProblem,
            name="delivery_door_problem",
            native_enum=False,
            length=20,
            values_callable=_enum_values,
        )
    )
    problem_note: Mapped[str | None] = mapped_column(String(300))  # the buyer's words
    problem_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cod_collected_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    arrived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DeliveryOtp(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """The code for one attempt. Only an HMAC of the code is stored (AGENTS.md 8.4)."""

    __tablename__ = "delivery_otps"

    delivery_task_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("delivery_tasks.id", ondelete="RESTRICT"), unique=True
    )
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # wrong codes
    reissue_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    status: Mapped[OtpStatus] = mapped_column(
        Enum(OtpStatus, name="delivery_otp_status", values_callable=_enum_values)
    )


class CashHandover(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Cash a rider handed to Cartmandu (Nepal roadmap N6). Operational only: the ledger already
    settled cash-on-delivery money at delivery (ADR 0002), so no ledger entry is made here."""

    __tablename__ = "cash_handovers"
    __table_args__ = (CheckConstraint("amount_paisa > 0", name="amount_positive"),)

    rider_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    amount_paisa: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str | None] = mapped_column(String(200))
    recorded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    idempotency_key: Mapped[str] = mapped_column(String(100), unique=True)
