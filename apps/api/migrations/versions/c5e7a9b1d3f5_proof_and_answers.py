"""Proof photos, an accepted return and the shop's side of a dispute (ADR 0042).

Revision ID: c5e7a9b1d3f5
Revises: b4d6f8a0c2e4
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c5e7a9b1d3f5"
down_revision: str | None = "b4d6f8a0c2e4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TEXTS = ("accept_note", "answer")
PHOTOS = ("photos", "answer_photos")
MOMENTS = ("accepted_at", "answered_at")


def upgrade() -> None:
    # A new enum value cannot be used in the transaction that adds it: commit it on its own.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE media_purpose ADD VALUE IF NOT EXISTS 'evidence'")
    for name in PHOTOS:
        op.add_column(
            "order_issues",
            sa.Column(name, postgresql.JSONB(), server_default="[]", nullable=False),
        )
    for name in TEXTS:
        op.add_column("order_issues", sa.Column(name, sa.Text(), server_default="", nullable=False))
    for name in MOMENTS:
        op.add_column("order_issues", sa.Column(name, sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    # The older code cannot read the new value (PostgreSQL cannot drop it), so its rows go.
    op.execute("DELETE FROM media_files WHERE purpose = 'evidence'")
    for name in (*PHOTOS, *TEXTS, *MOMENTS):
        op.drop_column("order_issues", name)
