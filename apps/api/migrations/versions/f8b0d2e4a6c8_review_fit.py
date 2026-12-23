"""How a size fits, in reviews and summed up per product.

Revision ID: f8b0d2e4a6c8
Revises: e7a9c1d3f5b7
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f8b0d2e4a6c8"
down_revision: str | None = "e7a9c1d3f5b7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FIT = postgresql.ENUM("small", "right", "large", name="review_fit", create_type=False)


def upgrade() -> None:
    FIT.create(op.get_bind(), checkfirst=True)
    op.add_column("reviews", sa.Column("size", sa.String(60), nullable=True))
    op.add_column("reviews", sa.Column("fit", FIT, nullable=True))
    op.add_column(
        "products",
        sa.Column("fit_counts", postgresql.JSONB(), server_default="{}", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("products", "fit_counts")
    op.drop_column("reviews", "fit")
    op.drop_column("reviews", "size")
    FIT.drop(op.get_bind(), checkfirst=True)
