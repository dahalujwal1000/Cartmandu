"""What the search compares with, in one Nepali spelling (ADR 0004).

Revision ID: d6f8b0c2e4a6
Revises: c5e7a9b1d3f5
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d6f8b0c2e4a6"
down_revision: str | None = "c5e7a9b1d3f5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# `search.spelling.fold` as it was on this day.
LONG, SHORT = "ीूईऊशषवँ\u200c\u200d", "िुइउससबं"
STEPS = (("(?:ं|[ङञणनम]्)ग", "ङ"), ("[ङञणनम]्", "ं"), (r"([ऀ-ॿ])्\1", r"\1"))
TEXTS = {
    "spelled_name": "name_en || ' ' || coalesce(name_ne, '') || ' ' || coalesce(brand, '')",
    "spelled_kind": "coalesce(name_romanized, name_ne, '')",
}


def upgrade() -> None:
    for column, text in TEXTS.items():
        folded = f"translate({text}, '{LONG}', '{SHORT}')"
        for pattern, replacement in STEPS:
            folded = f"regexp_replace({folded}, '{pattern}', '{replacement}', 'g')"
        op.add_column(
            "products",
            sa.Column(column, sa.Text(), sa.Computed(folded, persisted=True), nullable=False),
        )


def downgrade() -> None:
    for column in TEXTS:
        op.drop_column("products", column)
