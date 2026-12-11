"""media: private KYC documents for seller verification (Nepal roadmap N12)

Revision ID: e3a5c7e9b1d4
Revises: d1f3b5c7e9a2
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e3a5c7e9b1d4"
down_revision: str | None = "d1f3b5c7e9a2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A new enum value cannot be used in the transaction that adds it: commit it on its own.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE media_purpose ADD VALUE IF NOT EXISTS 'kyc'")
    op.add_column("media_files", sa.Column("content_type", sa.String(40), nullable=True))
    op.add_column(
        "media_files", sa.Column("delete_after", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("media_files", "delete_after")
    op.drop_column("media_files", "content_type")
