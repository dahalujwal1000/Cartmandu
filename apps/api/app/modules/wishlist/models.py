"""Wishlist items (M6): what a shopper saved, and the prices and stock their alerts compare."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, UUIDPrimaryKeyMixin


class WishlistItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "wishlist_items"
    __table_args__ = (UniqueConstraint("user_id", "product_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    # Lowest landed price when saved, and when the shopper was last told about a price.
    price_at_add_paisa: Mapped[int | None] = mapped_column(BigInteger)
    notified_price_paisa: Mapped[int | None] = mapped_column(BigInteger)
    wants_stock_alert: Mapped[bool] = mapped_column(default=True, server_default="true")
    # Set when the job (or saving) sees no stock; a back-in-stock alert clears it.
    seen_out_of_stock: Mapped[bool] = mapped_column(default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
