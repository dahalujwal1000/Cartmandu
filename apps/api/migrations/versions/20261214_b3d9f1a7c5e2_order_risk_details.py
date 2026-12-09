"""order risk details: what the COD risk scorer said (ADR 0017)

Revision ID: b3d9f1a7c5e2
Revises: a7e1c5b9d3f4
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "b3d9f1a7c5e2"
down_revision: str | None = "a7e1c5b9d3f4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("risk_score", sa.Float(), nullable=True))
    op.add_column(
        "orders",
        sa.Column("risk_reasons", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column("orders", sa.Column("risk_model", sa.String(length=80), nullable=True))
    op.create_check_constraint(
        op.f("ck_orders_risk_score_range"),
        "orders",
        "risk_score IS NULL OR (risk_score >= 0 AND risk_score <= 1)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_orders_risk_score_range"), "orders", type_="check")
    op.drop_column("orders", "risk_model")
    op.drop_column("orders", "risk_reasons")
    op.drop_column("orders", "risk_score")
