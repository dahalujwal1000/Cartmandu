"""The buyer opens the parcel with the rider before giving the code (ADR 0044).

Revision ID: b0d2f4a6c8e1
Revises: a9c1e3f5b7d9
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b0d2f4a6c8e1"
down_revision: str | None = "a9c1e3f5b7d9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A new enum value cannot be used in the transaction that adds it: commit it on its own.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE delivery_failure_reason ADD VALUE IF NOT EXISTS 'problem_found'")
    op.add_column("delivery_tasks", sa.Column("problem", sa.String(20), nullable=True))
    op.add_column("delivery_tasks", sa.Column("problem_note", sa.String(300), nullable=True))
    op.add_column(
        "delivery_tasks", sa.Column("problem_at", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    # The older code cannot read the new value (PostgreSQL cannot drop it).
    op.execute(
        "UPDATE delivery_tasks SET failure_reason = 'refused' "
        "WHERE failure_reason = 'problem_found'"
    )
    op.drop_column("delivery_tasks", "problem_at")
    op.drop_column("delivery_tasks", "problem_note")
    op.drop_column("delivery_tasks", "problem")
