"""review fraud check: the fake-review detector's verdict and the seller reviewed (ADR 0019)

Revision ID: c4e8a2f6b1d3
Revises: b3d9f1a7c5e2
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c4e8a2f6b1d3"
down_revision: str | None = "b3d9f1a7c5e2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A new enum value can be added inside the migration's transaction (PostgreSQL 12+); it is
    # only used by later transactions.
    op.execute("ALTER TYPE review_status ADD VALUE IF NOT EXISTS 'held'")
    op.add_column(
        "reviews",
        sa.Column(
            "seller_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", name=op.f("fk_reviews_seller_id_users"), ondelete="RESTRICT"),
            nullable=True,
        ),
    )
    op.create_index(op.f("ix_reviews_seller_id"), "reviews", ["seller_id"])
    op.add_column("reviews", sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("reviews", sa.Column("fraud_score", sa.Float(), nullable=True))
    op.add_column(
        "reviews",
        sa.Column("fraud_flags", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column("reviews", sa.Column("fraud_model", sa.String(length=80), nullable=True))
    op.add_column(
        "reviews", sa.Column("fraud_checked_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "reviews",
        sa.Column("fraud_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column("reviews", sa.Column("moderated_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        op.f("ix_reviews_unchecked"),
        "reviews",
        ["created_at"],
        postgresql_where=sa.text("fraud_checked_at IS NULL"),
    )
    op.create_check_constraint(
        op.f("ck_reviews_fraud_score_range"),
        "reviews",
        "fraud_score IS NULL OR (fraud_score >= 0 AND fraud_score <= 1)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_reviews_fraud_score_range"), "reviews", type_="check")
    op.drop_index(op.f("ix_reviews_unchecked"), table_name="reviews")
    op.drop_column("reviews", "moderated_at")
    op.drop_column("reviews", "fraud_attempts")
    op.drop_column("reviews", "fraud_checked_at")
    op.drop_column("reviews", "fraud_model")
    op.drop_column("reviews", "fraud_flags")
    op.drop_column("reviews", "fraud_score")
    op.drop_column("reviews", "delivered_at")
    op.drop_index(op.f("ix_reviews_seller_id"), table_name="reviews")
    op.drop_column("reviews", "seller_id")
    # PostgreSQL cannot drop an enum value: put held reviews back to hidden and leave the value.
    op.execute("UPDATE reviews SET status = 'hidden' WHERE status = 'held'")
