"""gift orders: a flag and a short message for the recipient (Nepal roadmap N4)

Revision ID: e1a3c5d7f9b2
Revises: d7f9b1c3e5a6
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e1a3c5d7f9b2"
down_revision: str | None = "d7f9b1c3e5a6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "orders", sa.Column("is_gift", sa.Boolean(), server_default="false", nullable=False)
    )
    op.add_column("orders", sa.Column("gift_message", sa.String(200), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "gift_message")
    op.drop_column("orders", "is_gift")
