"""The daily check of the ledger (ADR 0006).

Revision ID: e7a9c1d3f5b7
Revises: d6f8b0c2e4a6
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e7a9c1d3f5b7"
down_revision: str | None = "d6f8b0c2e4a6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ledger_checks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("orders", sa.Integer(), nullable=False),
        sa.Column("postings", sa.Integer(), nullable=False),
        sa.Column("debits_paisa", sa.BigInteger(), nullable=False),
        sa.Column("credits_paisa", sa.BigInteger(), nullable=False),
        sa.Column("balances", postgresql.JSONB(), nullable=False),
        sa.Column("problem_orders", sa.Integer(), nullable=False),
        sa.Column("problems", postgresql.JSONB(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ledger_checks")),
    )
    op.create_index(op.f("ix_ledger_checks_checked_at"), "ledger_checks", ["checked_at"])


def downgrade() -> None:
    op.drop_table("ledger_checks")
