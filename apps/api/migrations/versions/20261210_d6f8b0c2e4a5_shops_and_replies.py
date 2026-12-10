"""shops and replies: seller shop slugs and seller replies to reviews (M5)

Revision ID: d6f8b0c2e4a5
Revises: c4e6a8b0d2f3
Create Date: 2026-12-10
"""

import re
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d6f8b0c2e4a5"
down_revision: str | None = "c4e6a8b0d2f3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")[:80] or "shop"


def upgrade() -> None:
    op.add_column("seller_profiles", sa.Column("slug", sa.String(90), nullable=True))
    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT id, business_name FROM seller_profiles ORDER BY created_at, id")
    ).all()
    used: set[str] = set()
    for profile_id, name in rows:
        base = slug = _slugify(name)
        n = 2
        while slug in used:
            slug, n = f"{base}-{n}", n + 1
        used.add(slug)
        bind.execute(
            sa.text("UPDATE seller_profiles SET slug = :slug WHERE id = :id"),
            {"slug": slug, "id": profile_id},
        )
    op.alter_column("seller_profiles", "slug", nullable=False)
    op.create_unique_constraint(op.f("uq_seller_profiles_slug"), "seller_profiles", ["slug"])

    op.add_column("reviews", sa.Column("seller_reply", sa.Text(), nullable=True))
    op.add_column("reviews", sa.Column("replied_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("reviews", "replied_at")
    op.drop_column("reviews", "seller_reply")
    op.drop_constraint(op.f("uq_seller_profiles_slug"), "seller_profiles", type_="unique")
    op.drop_column("seller_profiles", "slug")
