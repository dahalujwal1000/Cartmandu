"""ads: campaigns in fixed home page slots, their products, impressions and clicks (ADR 0032)

Revision ID: c5e7a9b1d3f4
Revises: b3d5f7a9c1e2
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c5e7a9b1d3f4"
down_revision: str | None = "b3d5f7a9c1e2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ad_campaigns",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("advertiser_id", sa.Uuid(), nullable=True),
        sa.Column("slot", sa.String(32), nullable=False),
        sa.Column("is_house", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "starts_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("bid_paisa", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("daily_budget_paisa", sa.BigInteger(), nullable=True),
        sa.Column("brand", sa.String(80), nullable=False),
        sa.Column("headline", sa.String(120), nullable=False),
        sa.Column("sub", sa.String(200), server_default="", nullable=False),
        sa.Column("cta", sa.String(40), nullable=False),
        sa.Column("href", sa.String(300), nullable=False),
        sa.Column("bg", sa.String(7), server_default="#2a2b5e", nullable=False),
        sa.Column("fg", sa.String(7), server_default="#ffffff", nullable=False),
        sa.Column("audience", sa.String(80), server_default="", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["advertiser_id"],
            ["users.id"],
            name=op.f("fk_ad_campaigns_advertiser_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ad_campaigns")),
    )
    op.create_index(op.f("ix_ad_campaigns_advertiser_id"), "ad_campaigns", ["advertiser_id"])
    op.create_index(op.f("ix_ad_campaigns_slot"), "ad_campaigns", ["slot"])
    op.create_table(
        "ad_campaign_products",
        sa.Column("campaign_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["ad_campaigns.id"],
            name=op.f("fk_ad_campaign_products_campaign_id_ad_campaigns"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_ad_campaign_products_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("campaign_id", "product_id", name=op.f("pk_ad_campaign_products")),
    )
    op.create_table(
        "ad_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("campaign_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("visitor_hash", sa.String(64), nullable=False),
        sa.Column("billable", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("cost_paisa", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["ad_campaigns.id"],
            name=op.f("fk_ad_events_campaign_id_ad_campaigns"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ad_events")),
    )
    op.create_index(op.f("ix_ad_events_campaign_id"), "ad_events", ["campaign_id"])
    op.create_index(op.f("ix_ad_events_visitor_hash"), "ad_events", ["visitor_hash"])
    op.create_index(op.f("ix_ad_events_created_at"), "ad_events", ["created_at"])


def downgrade() -> None:
    op.drop_table("ad_events")
    op.drop_table("ad_campaign_products")
    op.drop_table("ad_campaigns")
