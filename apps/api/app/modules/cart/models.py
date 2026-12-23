import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin


class InOrderAdded(TimestampMixin):
    """Lines that are added together ("Buy again", signing in) each get a moment of their own. With
    the transaction's time they would all be equal, and change places when one of them changes."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )


class Cart(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One cart per signed-in buyer, or per guest browser (identified by a cookie token)."""

    __tablename__ = "carts"
    __table_args__ = (
        CheckConstraint(
            "(user_id IS NULL) <> (session_token_hash IS NULL)", name="exactly_one_owner"
        ),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True
    )
    # SHA-256 of the guest cookie token: a database leak does not reveal usable tokens.
    session_token_hash: Mapped[str | None] = mapped_column(String(64), unique=True)

    items: Mapped[list["CartItem"]] = relationship(
        back_populates="cart",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="(CartItem.created_at, CartItem.id)",
    )
    saved: Mapped[list["SavedItem"]] = relationship(
        back_populates="cart",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="(SavedItem.created_at, SavedItem.id)",
    )


class CartItem(UUIDPrimaryKeyMixin, InOrderAdded, Base):
    __tablename__ = "cart_items"
    __table_args__ = (
        UniqueConstraint("cart_id", "offer_id", name="uq_cart_items_cart_id_offer_id"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
    )

    cart_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("carts.id", ondelete="CASCADE"))
    offer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("offers.id", ondelete="RESTRICT"), index=True
    )
    quantity: Mapped[int] = mapped_column(Integer)
    # Ticked for checkout (N11): only ticked lines are quoted, ordered and then cleared.
    selected: Mapped[bool] = mapped_column(default=True, server_default=true())

    cart: Mapped[Cart] = relationship(back_populates="items")


class SavedItem(UUIDPrimaryKeyMixin, InOrderAdded, Base):
    """A line saved for later (N11): kept under the cart, not checked out."""

    __tablename__ = "saved_items"
    __table_args__ = (
        UniqueConstraint("cart_id", "offer_id", name="uq_saved_items_cart_id_offer_id"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
    )

    cart_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("carts.id", ondelete="CASCADE"))
    offer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("offers.id", ondelete="RESTRICT"), index=True
    )
    quantity: Mapped[int] = mapped_column(Integer)

    cart: Mapped[Cart] = relationship(back_populates="saved")
