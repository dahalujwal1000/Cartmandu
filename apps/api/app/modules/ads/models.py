"""Ads (ADR 0032): paid and house placements in fixed home page slots, and what visitors saw.

Ads never change organic ranking: they only fill reserved slots. No money moves: spend is the
billable clicks times the bid, reported to admins, never charged (AGENTS.md rule 1).
"""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, UUIDPrimaryKeyMixin

SLOTS = (
    "top_strip",  # house
    "home_leaderboard",  # paid, up to 3 rotate
    "home_grid_sponsored",  # paid, sponsored product cards
    "home_split_left",  # paid
    "home_split_right",  # house
    "home_brand_row",  # paid, a shop and 3 of its products
)


class AdCampaign(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "ad_campaigns"

    # The seller who pays; null for Cartmandu's own (house) promotions.
    advertiser_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    slot: Mapped[str] = mapped_column(String(32), index=True)
    is_house: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    bid_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")  # per click
    daily_budget_paisa: Mapped[int | None] = mapped_column(BigInteger)
    brand: Mapped[str] = mapped_column(String(80))
    headline: Mapped[str] = mapped_column(String(120))
    sub: Mapped[str] = mapped_column(String(200), default="", server_default="")
    cta: Mapped[str] = mapped_column(String(40))
    href: Mapped[str] = mapped_column(String(300))
    bg: Mapped[str] = mapped_column(String(7), default="#2a2b5e", server_default="#2a2b5e")
    fg: Mapped[str] = mapped_column(String(7), default="#ffffff", server_default="#ffffff")
    # "Why this ad?": the shopping area the advertiser chose, in the visitor's words.
    audience: Mapped[str] = mapped_column(String(80), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Seller self-serve (N16, ADR 0037): "pending" until an admin approves; only "approved"
    # campaigns serve. House and seeded campaigns are approved.
    review_status: Mapped[str] = mapped_column(
        String(10), default="approved", server_default="approved"
    )
    review_note: Mapped[str | None] = mapped_column(String(300))


class AdCampaignProduct(Base):
    """Products a campaign promotes (sponsored cards, brand row), in display order."""

    __tablename__ = "ad_campaign_products"

    campaign_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("ad_campaigns.id", ondelete="CASCADE"), primary_key=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class AdEvent(UUIDPrimaryKeyMixin, Base):
    """One impression or click. The visitor is a hash of an anonymous cookie, never a person."""

    __tablename__ = "ad_events"

    campaign_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("ad_campaigns.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(10))  # impression | click
    visitor_hash: Mapped[str] = mapped_column(String(64), index=True)
    # Only the first click per visitor, campaign and day is billable (click fraud, ADR 0032).
    billable: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    cost_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
