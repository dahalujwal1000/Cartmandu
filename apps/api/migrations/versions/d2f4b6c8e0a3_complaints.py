"""Complaints with a number and a last day for the answer (ADR 0047).

Revision ID: d2f4b6c8e0a3
Revises: c1e3a5b7d9f2
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d2f4b6c8e0a3"
down_revision: str | None = "c1e3a5b7d9f2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    now = sa.text("now()")
    op.create_table(
        "complaints",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("number", sa.BigInteger(), sa.Identity(start=1001), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("contact", sa.String(254), nullable=False),
        sa.Column("topic", sa.String(10), nullable=False),
        sa.Column("order_number", sa.String(24)),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("answer_by", sa.Date(), nullable=False),
        sa.Column("answer", sa.Text()),
        sa.Column("answered_at", sa.DateTime(timezone=True)),
        sa.Column("answered_by", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.UniqueConstraint("number"),
    )
    op.create_index("ix_complaints_user_id", "complaints", ["user_id"])
    op.create_index(
        "ix_complaints_answered_at_answer_by", "complaints", ["answered_at", "answer_by"]
    )


def downgrade() -> None:
    op.drop_table("complaints")
