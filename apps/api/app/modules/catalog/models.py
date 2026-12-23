"""Catalogue tables: categories, products, variants, seller offers and price history.

Money is integer paisa (AGENTS.md rule 3). See docs/erd.md "Catalogue and search".
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    false,
    true,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.search.spelling import fold_sql

SPELLED_NAME = "name_en || ' ' || coalesce(name_ne, '') || ' ' || coalesce(brand, '')"
# The search words say what kind it is; a seller's own product has only its Nepali name.
SPELLED_KIND = "coalesce(name_romanized, name_ne, '')"


class Category(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Two-level tree: top-level categories and their subcategories."""

    __tablename__ = "categories"

    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    name_en: Mapped[str] = mapped_column(String(80))
    name_ne: Mapped[str | None] = mapped_column(String(80))
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Hidden by an admin (N10): out of navigation, filters and suggestions; products stay.
    is_hidden: Mapped[bool] = mapped_column(default=False, server_default=false())

    parent: Mapped["Category | None"] = relationship(remote_side="Category.id")


class Product(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("mrp_paisa IS NULL OR mrp_paisa > 0", name="mrp_positive"),
        # Trigram indexes for search (migration a1c3e5f7b9d2, ADR 0004). Declared here so
        # autogenerate does not try to drop them.
        *(
            Index(
                f"ix_products_{col}_trgm",
                col,
                postgresql_using="gin",
                postgresql_ops={col: "gin_trgm_ops"},
            )
            for col in ("name_en", "name_ne", "name_romanized")
        ),
    )

    # Stable id from the catalogue file (e.g. "P0001"), so re-running the import updates rows.
    external_ref: Mapped[str | None] = mapped_column(String(20), unique=True)
    category_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )
    slug: Mapped[str] = mapped_column(String(160), unique=True)
    brand: Mapped[str | None] = mapped_column(String(80))
    name_en: Mapped[str] = mapped_column(String(200))
    name_ne: Mapped[str | None] = mapped_column(String(200))
    # Search words that say what it is, Romanized and in Nepali ("juta jutta shoes जुत्ता").
    name_romanized: Mapped[str | None] = mapped_column(Text)
    # What the search compares with, in one spelling (search/spelling.py). PostgreSQL writes them.
    spelled_name: Mapped[str] = mapped_column(
        Text, Computed(fold_sql(SPELLED_NAME), persisted=True), deferred=True
    )
    spelled_kind: Mapped[str] = mapped_column(
        Text, Computed(fold_sql(SPELLED_KIND), persisted=True), deferred=True
    )
    description: Mapped[str | None] = mapped_column(Text)
    mrp_paisa: Mapped[int | None] = mapped_column(BigInteger)
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    # [{url, thumb, alt, credit_name, credit_url, source, media_id}]: catalogue photos are
    # hotlinked; a seller's uploads (source "upload") are stored by us (ADR 0023).
    images: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default="[]")
    # The seller who added the product with "New listing"; only they change its photos.
    created_by_seller_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    # Published reviews only, kept in step by the reviews module (reviews/ratings.py).
    rating_count: Mapped[int] = mapped_column(default=0, server_default="0")
    rating_sum: Mapped[int] = mapped_column(default=0, server_default="0")
    # How many of them say the size is small, right or large (catalog/fit.py).
    fit_counts: Mapped[dict[str, int]] = mapped_column(JSONB, default=dict, server_default="{}")
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    category: Mapped[Category] = relationship(lazy="joined")
    variants: Mapped[list["ProductVariant"]] = relationship(
        back_populates="product",
        lazy="selectin",
        order_by="(ProductVariant.position, ProductVariant.sku)",
    )


class ProductVariant(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "product_variants"

    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="RESTRICT"), index=True
    )
    sku: Mapped[str] = mapped_column(String(60), unique=True)
    # {"size": "M", "colour": "Black"}; empty for single-variant products.
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    # The place in the list a buyer chooses from: sizes go from small to large (ADR 0040).
    position: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")

    product: Mapped[Product] = relationship(back_populates="variants")
    offers: Mapped[list["Offer"]] = relationship(back_populates="variant", lazy="selectin")


class Offer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One seller's price and stock for one variant."""

    __tablename__ = "offers"
    __table_args__ = (
        UniqueConstraint("variant_id", "seller_id", name="uq_offers_variant_id_seller_id"),
        CheckConstraint("price_paisa > 0", name="price_positive"),
        CheckConstraint("delivery_fee_paisa >= 0", name="delivery_fee_non_negative"),
        CheckConstraint("stock >= 0", name="stock_non_negative"),
        CheckConstraint(
            "delivery_days_min >= 0 AND delivery_days_max >= delivery_days_min",
            name="delivery_days_range",
        ),
    )

    variant_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("product_variants.id", ondelete="RESTRICT")
    )
    seller_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    price_paisa: Mapped[int] = mapped_column(BigInteger)
    delivery_fee_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    stock: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    cod_available: Mapped[bool] = mapped_column(default=True, server_default=true())
    delivery_days_min: Mapped[int] = mapped_column(Integer, default=2, server_default="2")
    delivery_days_max: Mapped[int] = mapped_column(Integer, default=4, server_default="4")
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())

    variant: Mapped[ProductVariant] = relationship(back_populates="offers")

    @property
    def landed_price_paisa(self) -> int:
        return self.price_paisa + self.delivery_fee_paisa


class PriceHistory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Append-only record of an offer's price; one row per price change."""

    __tablename__ = "price_history"
    __table_args__ = (
        Index("ix_price_history_offer_id_recorded_at", "offer_id", "recorded_at"),
        CheckConstraint("price_paisa > 0", name="price_positive"),
    )

    offer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("offers.id", ondelete="RESTRICT"))
    price_paisa: Mapped[int] = mapped_column(BigInteger)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SaleEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A festival sale (N9, ADR 0034): Dashain, Tihar, 11.11. Runs from starts_at (inclusive)
    to ends_at (exclusive); ended_at is set when an admin ends it early."""

    __tablename__ = "sale_events"
    __table_args__ = (CheckConstraint("ends_at > starts_at", name="ends_after_start"),)

    slug: Mapped[str] = mapped_column(String(140), unique=True)
    theme: Mapped[str] = mapped_column(String(24), server_default="classic")
    name_en: Mapped[str] = mapped_column(String(80))
    name_ne: Mapped[str | None] = mapped_column(String(80))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))


class SaleOffer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A seller's own offer in a sale, at its own sale price, for at most unit_cap units."""

    __tablename__ = "sale_offers"
    __table_args__ = (
        UniqueConstraint("event_id", "offer_id", name="uq_sale_offers_event_id_offer_id"),
        CheckConstraint("sale_price_paisa > 0", name="sale_price_positive"),
        CheckConstraint("unit_cap > 0", name="unit_cap_positive"),
        CheckConstraint("units_sold >= 0 AND units_sold <= unit_cap", name="units_within_cap"),
    )

    event_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sale_events.id", ondelete="RESTRICT"), index=True
    )
    offer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("offers.id", ondelete="RESTRICT"), index=True
    )
    sale_price_paisa: Mapped[int] = mapped_column(BigInteger)
    unit_cap: Mapped[int] = mapped_column(Integer)
    units_sold: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
