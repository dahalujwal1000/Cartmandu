"""ads review status; daily counters for seller analytics (Nepal roadmap N16)

Revision ID: c6e8a0b2d4f5
Revises: b4d6f8a0c2e3
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c6e8a0b2d4f5"
down_revision: str | None = "b4d6f8a0c2e3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "ad_campaigns",
        sa.Column("review_status", sa.String(10), server_default="approved", nullable=False),
    )
    op.add_column("ad_campaigns", sa.Column("review_note", sa.String(300), nullable=True))
    op.create_table(
        "product_view_days",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("views", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_product_view_days_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("product_id", "day", name=op.f("pk_product_view_days")),
    )
    op.create_table(
        "cart_add_days",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("seller_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("adds", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_cart_add_days_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["seller_id"],
            ["users.id"],
            name=op.f("fk_cart_add_days_seller_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("product_id", "seller_id", "day", name=op.f("pk_cart_add_days")),
    )


def downgrade() -> None:
    op.drop_table("cart_add_days")
    op.drop_table("product_view_days")
    op.drop_column("ad_campaigns", "review_note")
    op.drop_column("ad_campaigns", "review_status")
