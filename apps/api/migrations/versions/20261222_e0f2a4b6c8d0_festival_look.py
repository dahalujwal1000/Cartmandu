"""The shop's festival look: one row, set by an admin (ADR 0038)."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e0f2a4b6c8d0"
down_revision: str | None = "d8e0a2b4c6f8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "festival_look",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("look", sa.String(24), nullable=False),
        sa.Column("chosen_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "id = '00000000-0000-0000-0000-000000000001'", name=op.f("ck_festival_look_one_row")
        ),
        sa.ForeignKeyConstraint(
            ["chosen_by"],
            ["users.id"],
            name=op.f("fk_festival_look_chosen_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_festival_look")),
    )


def downgrade() -> None:
    op.drop_table("festival_look")
