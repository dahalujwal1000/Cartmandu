"""cash handovers: cash riders hand to Cartmandu (Nepal roadmap N6)

Revision ID: a5c7e9f1b3d6
Revises: f3b5d7e9a1c4
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a5c7e9f1b3d6"
down_revision: str | None = "f3b5d7e9a1c4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cash_handovers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("rider_id", sa.Uuid(), nullable=False),
        sa.Column("amount_paisa", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.String(200), nullable=True),
        sa.Column("recorded_by", sa.Uuid(), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["rider_id"],
            ["users.id"],
            name=op.f("fk_cash_handovers_rider_id_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"],
            ["users.id"],
            name=op.f("fk_cash_handovers_recorded_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_cash_handovers")),
        sa.UniqueConstraint("idempotency_key", name=op.f("uq_cash_handovers_idempotency_key")),
        sa.CheckConstraint("amount_paisa > 0", name=op.f("ck_cash_handovers_amount_positive")),
    )
    op.create_index(op.f("ix_cash_handovers_rider_id"), "cash_handovers", ["rider_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_cash_handovers_rider_id"), table_name="cash_handovers")
    op.drop_table("cash_handovers")
