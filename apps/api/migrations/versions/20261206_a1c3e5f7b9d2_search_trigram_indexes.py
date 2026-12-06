"""search trigram indexes

Revision ID: a1c3e5f7b9d2
Revises: ed78e655834d
Create Date: 2026-12-06 16:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "a1c3e5f7b9d2"
down_revision: str | None = "ed78e655834d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = ("name_en", "name_ne", "name_romanized")


def upgrade() -> None:
    # pg_trgm ships with PostgreSQL; it powers ILIKE '%term%' indexes and typo tolerance.
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    for column in COLUMNS:
        op.execute(
            f"CREATE INDEX ix_products_{column}_trgm ON products USING gin ({column} gin_trgm_ops)"
        )


def downgrade() -> None:
    for column in COLUMNS:
        op.execute(f"DROP INDEX IF EXISTS ix_products_{column}_trgm")
    # The extension is left installed: other objects may depend on it.
