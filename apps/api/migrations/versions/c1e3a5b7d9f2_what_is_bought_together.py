"""Find what is bought together with a product (ADR 0045).

Revision ID: c1e3a5b7d9f2
Revises: b0d2f4a6c8e1
Create Date: 2026-12-24
"""

from collections.abc import Sequence

from alembic import op

revision: str = "c1e3a5b7d9f2"
down_revision: str | None = "b0d2f4a6c8e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_order_items_product_slug", "order_items", ["product_slug"])


def downgrade() -> None:
    op.drop_index("ix_order_items_product_slug", table_name="order_items")
