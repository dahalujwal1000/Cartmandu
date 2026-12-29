"""Checkouts, orders, their audit trail and the escrow ledger.

These tables live in the escrow module because escrow is the only code allowed to write order
state or ledger entries (docs/state-machines.md section 5, ADR 0002). Other modules read them
through `escrow.service`.
"""

import enum
import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


def _enum_values(enum_cls: type[enum.Enum]) -> list[str]:
    return [member.value for member in enum_cls]


class OrderStatus(enum.StrEnum):
    PLACED = "PLACED"
    PAYMENT_PENDING = "PAYMENT_PENDING"
    PAID_HELD = "PAID_HELD"
    COD_PENDING = "COD_PENDING"
    SHIPPED = "SHIPPED"
    DELIVERED_AWAITING_OTP = "DELIVERED_AWAITING_OTP"
    COMPLETED = "COMPLETED"
    FAILED_DELIVERY = "FAILED_DELIVERY"
    RETURN_REQUESTED = "RETURN_REQUESTED"
    DISPUTED = "DISPUTED"
    REFUNDED = "REFUNDED"
    CANCELLED = "CANCELLED"


class PaymentMethod(enum.StrEnum):
    COD = "cod"
    ESEWA = "esewa"
    KHALTI = "khalti"
    FONEPAY = "fonepay"  # QR, mock only (ADR 0033)
    CONNECTIPS = "connectips"  # bank transfer, mock only (ADR 0033)

    @property
    def prepaid(self) -> bool:
        return self is not PaymentMethod.COD


class RiskLevel(enum.StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class ActorRole(enum.StrEnum):
    BUYER = "buyer"
    SELLER = "seller"
    RIDER = "rider"
    ADMIN = "admin"
    SYSTEM = "system"


class LedgerAccount(enum.StrEnum):
    BUYER = "buyer"
    ESCROW = "escrow"
    SELLER = "seller"
    PLATFORM = "platform"
    COD_COLLECTED = "cod_collected"
    # Cartmandu's coupon budget (ADR 0015): debited when a discounted order is paid out, so the
    # seller still gets the full price. Its balance is never positive.
    PROMOTION = "promotion"


class Direction(enum.StrEnum):
    DEBIT = "debit"
    CREDIT = "credit"


def _status_enum() -> Enum:
    return Enum(OrderStatus, name="order_status", values_callable=_enum_values)


def _method_enum() -> Enum:
    return Enum(PaymentMethod, name="payment_method", values_callable=_enum_values)


class Checkout(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One "Place order" click. Splits into one order per seller."""

    __tablename__ = "checkouts"
    __table_args__ = (
        CheckConstraint(
            "total_paisa = subtotal_paisa + delivery_fee_paisa - discount_paisa",
            name="total_adds_up",
        ),
    )

    # Human-friendly order number shown to people ("CM-000123").
    number: Mapped[int] = mapped_column(BigInteger, Identity(start=1001), unique=True)
    buyer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    # Guests see their orders on the device that placed them (SHA-256 of the cart cookie token).
    guest_token_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True)
    address_snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB)
    payment_method: Mapped[PaymentMethod] = mapped_column(_method_enum())
    subtotal_paisa: Mapped[int] = mapped_column(BigInteger)
    delivery_fee_paisa: Mapped[int] = mapped_column(BigInteger)
    discount_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    total_paisa: Mapped[int] = mapped_column(BigInteger)
    coupon_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("coupons.id", ondelete="RESTRICT"), index=True
    )
    coupon_code: Mapped[str | None] = mapped_column(String(20))

    orders: Mapped[list["Order"]] = relationship(
        back_populates="checkout", lazy="selectin", order_by="Order.seq"
    )


class Order(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """What one seller owes one buyer. Has its own state, escrow balance and delivery OTP."""

    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("checkout_id", "seq", name="uq_orders_checkout_id_seq"),
        CheckConstraint(
            "total_paisa = subtotal_paisa + delivery_fee_paisa - discount_paisa",
            name="total_adds_up",
        ),
        CheckConstraint(
            "deposit_paisa >= 0 AND deposit_paisa <= total_paisa", name="deposit_in_range"
        ),
        CheckConstraint(
            "risk_score IS NULL OR (risk_score >= 0 AND risk_score <= 1)", name="risk_score_range"
        ),
        Index("ix_orders_seller_id_status", "seller_id", "status"),
    )

    checkout_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("checkouts.id", ondelete="RESTRICT"))
    seq: Mapped[int] = mapped_column(Integer)  # 1, 2, ... within the checkout
    buyer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    status: Mapped[OrderStatus] = mapped_column(_status_enum(), index=True)
    payment_method: Mapped[PaymentMethod] = mapped_column(_method_enum())
    subtotal_paisa: Mapped[int] = mapped_column(BigInteger)
    delivery_fee_paisa: Mapped[int] = mapped_column(BigInteger)
    discount_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    total_paisa: Mapped[int] = mapped_column(BigInteger)
    deposit_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    risk_level: Mapped[RiskLevel | None] = mapped_column(
        Enum(RiskLevel, name="risk_level", values_callable=_enum_values)
    )
    risk_fallback: Mapped[bool] = mapped_column(default=False, server_default="false")
    # What the COD risk scorer said (ADR 0017); null for prepaid orders and fallbacks.
    risk_score: Mapped[float | None] = mapped_column(Float)
    risk_reasons: Mapped[list[str] | None] = mapped_column(JSONB(none_as_null=True))
    risk_model: Mapped[str | None] = mapped_column(String(80))
    ships_from_district: Mapped[str] = mapped_column(String(40))
    earliest_date: Mapped[date] = mapped_column(Date)
    latest_date: Mapped[date] = mapped_column(Date)
    # The seller's last day to send it (ADR 0041); null for orders from before that rule.
    ship_by: Mapped[date | None] = mapped_column(Date)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Gift orders (Nepal roadmap N4): the same message on every order of the checkout.
    is_gift: Mapped[bool] = mapped_column(default=False, server_default="false")
    gift_message: Mapped[str | None] = mapped_column(String(200))

    checkout: Mapped[Checkout] = relationship(back_populates="orders", lazy="joined")
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", lazy="selectin", order_by="OrderItem.created_at"
    )
    events: Mapped[list["OrderEvent"]] = relationship(
        lazy="selectin", order_by="OrderEvent.created_at"
    )

    @property
    def number(self) -> str:
        """`CM-001001-1`: the checkout number plus this order's place in it."""
        return f"CM-{self.checkout.number:06d}-{self.seq}"

    @property
    def pickup(self) -> bool:
        """The buyer collects it at a counter (ADR 0035)."""
        return bool(self.checkout.address_snapshot.get("pickup_point"))


class OrderItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A line as it was bought: price and name are snapshots, never re-read from the catalogue."""

    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("unit_price_paisa > 0", name="price_positive"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    offer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("offers.id", ondelete="RESTRICT"), index=True
    )
    product_slug: Mapped[str] = mapped_column(String(200), index=True)
    name_en: Mapped[str] = mapped_column(String(200))
    name_ne: Mapped[str | None] = mapped_column(String(200))
    variant_attributes: Mapped[dict[str, str]] = mapped_column(JSONB, default=dict)
    image: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    unit_price_paisa: Mapped[int] = mapped_column(BigInteger)
    quantity: Mapped[int] = mapped_column(Integer)

    order: Mapped[Order] = relationship(back_populates="items")

    @property
    def line_total_paisa(self) -> int:
        return self.unit_price_paisa * self.quantity


# How the reason of a failed delivery starts when the buyer opened the parcel at the door and it was
# not what they had ordered (ADR 0044): that is the shop's doing, not the buyer's.
PROBLEM_AT_DOOR = "problem_found"


class OrderEvent(UUIDPrimaryKeyMixin, Base):
    """Append-only audit row for every state change (a database trigger blocks edits)."""

    __tablename__ = "order_events"
    __table_args__ = (
        UniqueConstraint("order_id", "idempotency_key", name="uq_order_events_order_id_key"),
        Index("ix_order_events_order_id_created_at", "order_id", "created_at"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"))
    transition: Mapped[str | None] = mapped_column(String(8))  # "T4"; null for creation
    from_status: Mapped[OrderStatus | None] = mapped_column(_status_enum())
    to_status: Mapped[OrderStatus] = mapped_column(_status_enum())
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    actor_role: Mapped[ActorRole] = mapped_column(
        Enum(ActorRole, name="actor_role", values_callable=_enum_values)
    )
    reason: Mapped[str | None] = mapped_column(String(500))
    request_id: Mapped[str | None] = mapped_column(String(64))
    idempotency_key: Mapped[str] = mapped_column(String(160))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp(), nullable=False
    )


class LedgerEntry(UUIDPrimaryKeyMixin, Base):
    """One leg of a double-entry posting. Append-only (ADR 0002); balances are sums."""

    __tablename__ = "ledger_entries"
    __table_args__ = (
        UniqueConstraint(
            "idempotency_key", "account", "direction", name="uq_ledger_entries_key_account_dir"
        ),
        CheckConstraint("amount_paisa > 0", name="amount_positive"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="RESTRICT"), index=True
    )
    posting_id: Mapped[uuid.UUID] = mapped_column(index=True)
    account: Mapped[LedgerAccount] = mapped_column(
        Enum(LedgerAccount, name="ledger_account", values_callable=_enum_values)
    )
    direction: Mapped[Direction] = mapped_column(
        Enum(Direction, name="ledger_direction", values_callable=_enum_values)
    )
    amount_paisa: Mapped[int] = mapped_column(BigInteger)
    reason: Mapped[str] = mapped_column(String(40))
    idempotency_key: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp(), nullable=False
    )


class LedgerCheck(UUIDPrimaryKeyMixin, Base):
    """One daily look at the whole ledger and what it found (escrow/books.py)."""

    __tablename__ = "ledger_checks"

    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    orders: Mapped[int] = mapped_column(Integer)
    postings: Mapped[int] = mapped_column(Integer)
    debits_paisa: Mapped[int] = mapped_column(BigInteger)
    credits_paisa: Mapped[int] = mapped_column(BigInteger)
    balances: Mapped[dict[str, int]] = mapped_column(JSONB)  # per account, credits minus debits
    problem_orders: Mapped[int] = mapped_column(Integer)
    # The first of them: {order_id, number, status, codes}
    problems: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
