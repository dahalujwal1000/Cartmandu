"""vat registered: synthetic VAT registration on seller profiles, for receipts (M8)

Revision ID: a1c3e5b7d9f0
Revises: f0b2d4e6a8c9
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a1c3e5b7d9f0"
down_revision: str | None = "f0b2d4e6a8c9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "seller_profiles",
        sa.Column("vat_registered", sa.Boolean(), server_default="false", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("seller_profiles", "vat_registered")
