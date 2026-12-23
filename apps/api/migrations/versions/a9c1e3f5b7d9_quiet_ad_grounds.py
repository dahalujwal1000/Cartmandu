"""The demo adverts in Cartmandu's navy family, not teal, brown and green (DESIGN.md, Ads).

Revision ID: a9c1e3f5b7d9
Revises: f8b0d2e4a6c8
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a9c1e3f5b7d9"
down_revision: str | None = "f8b0d2e4a6c8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

GROUNDS = (("#0e3b3a", "#1f3557"), ("#7a3e12", "#3a2950"), ("#2f4a2a", "#1f3557"))
# Two old grounds became the same blue; the slot tells them apart on the way back.
SLOT_OF_GREEN = "home_split_left"

ads = sa.table("ad_campaigns", sa.column("bg", sa.String), sa.column("slot", sa.String))


def upgrade() -> None:
    for old, new in GROUNDS:
        op.execute(ads.update().where(ads.c.bg == old).values(bg=new))


def downgrade() -> None:
    (teal, blue), (brown, plum), (green, _) = GROUNDS
    in_green_slot = ads.c.slot == SLOT_OF_GREEN
    op.execute(ads.update().where(ads.c.bg == blue, in_green_slot).values(bg=green))
    op.execute(ads.update().where(ads.c.bg == blue).values(bg=teal))
    op.execute(ads.update().where(ads.c.bg == plum).values(bg=brown))
