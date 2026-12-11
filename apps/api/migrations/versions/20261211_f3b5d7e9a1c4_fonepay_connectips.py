"""payment methods fonepay and connectips, mock only (Nepal roadmap N5, ADR 0033)

Revision ID: f3b5d7e9a1c4
Revises: e1a3c5d7f9b2
Create Date: 2026-12-11

PostgreSQL cannot drop a value from an enum, so the downgrade leaves both values in place;
nothing uses them once the code is rolled back.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "f3b5d7e9a1c4"
down_revision: str | None = "e1a3c5d7f9b2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A new enum value cannot be used in the transaction that adds it: commit it on its own.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'fonepay'")
        op.execute("ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'connectips'")


def downgrade() -> None:
    pass
