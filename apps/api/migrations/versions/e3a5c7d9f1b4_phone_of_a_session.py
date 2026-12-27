"""The phone behind a session of the Android app, for order messages (ADR 0051).

Revision ID: e3a5c7d9f1b4
Revises: d2f4b6c8e0a3
Create Date: 2026-12-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e3a5c7d9f1b4"
down_revision: str | None = "d2f4b6c8e0a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("auth_sessions", sa.Column("installation_id", sa.String(255), nullable=True))
    op.create_unique_constraint(
        "uq_auth_sessions_installation_id", "auth_sessions", ["installation_id"]
    )


def downgrade() -> None:
    op.drop_constraint("uq_auth_sessions_installation_id", "auth_sessions", type_="unique")
    op.drop_column("auth_sessions", "installation_id")
