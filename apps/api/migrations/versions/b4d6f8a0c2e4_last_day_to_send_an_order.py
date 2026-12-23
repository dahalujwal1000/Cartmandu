"""The last day on which a seller can send an order (ADR 0041).

Orders placed before this have none, so none of them is cancelled for being late.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4d6f8a0c2e4"
down_revision: str | None = "a2c4e6f8b0d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("ship_by", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "ship_by")
