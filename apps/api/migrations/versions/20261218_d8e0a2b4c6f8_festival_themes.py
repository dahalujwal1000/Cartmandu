"""Store the admin's artwork choice for each sale."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d8e0a2b4c6f8"
down_revision: str | None = "c6e8a0b2d4f5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "sale_events",
        sa.Column("theme", sa.String(24), nullable=False, server_default="classic"),
    )


def downgrade() -> None:
    op.drop_column("sale_events", "theme")
