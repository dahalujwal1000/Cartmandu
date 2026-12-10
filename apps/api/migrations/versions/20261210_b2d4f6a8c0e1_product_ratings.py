"""product ratings: published review count and total on each product (M3)

Revision ID: b2d4f6a8c0e1
Revises: a7c9e1f3b5d8
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b2d4f6a8c0e1"
down_revision: str | None = "a7c9e1f3b5d8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "products", sa.Column("rating_count", sa.Integer(), server_default="0", nullable=False)
    )
    op.add_column(
        "products", sa.Column("rating_sum", sa.Integer(), server_default="0", nullable=False)
    )
    # From the reviews already published.
    op.execute(
        """
        UPDATE products p SET rating_count = r.n, rating_sum = r.total
        FROM (
            SELECT product_id, count(*) AS n, sum(rating) AS total
            FROM reviews WHERE status = 'published' GROUP BY product_id
        ) r
        WHERE r.product_id = p.id
        """
    )


def downgrade() -> None:
    op.drop_column("products", "rating_sum")
    op.drop_column("products", "rating_count")
