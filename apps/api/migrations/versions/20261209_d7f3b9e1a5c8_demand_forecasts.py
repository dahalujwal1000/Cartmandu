"""demand forecasts: the latest forecast and restock levels per listing (ADR 0020)

Revision ID: d7f3b9e1a5c8
Revises: c4e8a2f6b1d3
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d7f3b9e1a5c8"
down_revision: str | None = "c4e8a2f6b1d3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "demand_forecasts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("offer_id", sa.Uuid(), nullable=False),
        sa.Column("seller_id", sa.Uuid(), nullable=False),
        sa.Column("computed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("history_end", sa.Date(), nullable=False),
        sa.Column("daily", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("expected_units", sa.Float(), nullable=False),
        sa.Column("reorder_point", sa.Float(), nullable=False),
        sa.Column("order_up_to", sa.Float(), nullable=False),
        sa.Column("lead_time_days", sa.Integer(), nullable=False),
        sa.Column("model_version", sa.String(length=80), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "expected_units >= 0", name=op.f("ck_demand_forecasts_expected_not_negative")
        ),
        sa.CheckConstraint(
            "lead_time_days > 0", name=op.f("ck_demand_forecasts_lead_time_positive")
        ),
        sa.ForeignKeyConstraint(
            ["offer_id"],
            ["offers.id"],
            name=op.f("fk_demand_forecasts_offer_id_offers"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["seller_id"],
            ["users.id"],
            name=op.f("fk_demand_forecasts_seller_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_demand_forecasts")),
        sa.UniqueConstraint("offer_id", name=op.f("uq_demand_forecasts_offer_id")),
    )
    op.create_index(
        op.f("ix_demand_forecasts_seller_id"), "demand_forecasts", ["seller_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_demand_forecasts_seller_id"), table_name="demand_forecasts")
    op.drop_table("demand_forecasts")
