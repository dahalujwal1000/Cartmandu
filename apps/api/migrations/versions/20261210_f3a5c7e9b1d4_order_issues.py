"""order issues: a buyer's return request or problem report after delivery (ADR 0022)

Revision ID: f3a5c7e9b1d4
Revises: e5a1c7d9f2b4
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f3a5c7e9b1d4"
down_revision: str | None = "e5a1c7d9f2b4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "order_issues",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Enum("return", "problem", name="order_issue_kind"), nullable=False),
        sa.Column(
            "reason",
            sa.Enum(
                "damaged",
                "wrong_item",
                "not_as_described",
                "missing_items",
                "other",
                name="order_issue_reason",
            ),
            nullable=False,
        ),
        sa.Column("details", sa.Text(), server_default="", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["orders.id"],
            name=op.f("fk_order_issues_order_id_orders"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_issues")),
        sa.UniqueConstraint("order_id", "kind", name=op.f("uq_order_issues_order_id")),
    )
    op.create_index(op.f("ix_order_issues_order_id"), "order_issues", ["order_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_order_issues_order_id"), table_name="order_issues")
    op.drop_table("order_issues")
    sa.Enum(name="order_issue_reason").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="order_issue_kind").drop(op.get_bind(), checkfirst=True)
