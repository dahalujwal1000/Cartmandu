"""cart: tick lines for checkout, and save lines for later (Nepal roadmap N11)

Revision ID: d1f3b5c7e9a2
Revises: c9e1a3b5d7f0
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d1f3b5c7e9a2"
down_revision: str | None = "c9e1a3b5d7f0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "cart_items",
        sa.Column("selected", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.create_table(
        "saved_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("cart_id", sa.Uuid(), nullable=False),
        sa.Column("offer_id", sa.Uuid(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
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
        sa.CheckConstraint("quantity > 0", name=op.f("ck_saved_items_quantity_positive")),
        sa.ForeignKeyConstraint(
            ["cart_id"], ["carts.id"], name=op.f("fk_saved_items_cart_id_carts"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["offer_id"],
            ["offers.id"],
            name=op.f("fk_saved_items_offer_id_offers"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_saved_items")),
        sa.UniqueConstraint("cart_id", "offer_id", name="uq_saved_items_cart_id_offer_id"),
    )
    op.create_index(op.f("ix_saved_items_offer_id"), "saved_items", ["offer_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_saved_items_offer_id"), table_name="saved_items")
    op.drop_table("saved_items")
    op.drop_column("cart_items", "selected")
