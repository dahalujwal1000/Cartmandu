"""festival sales: sale events and the offers sellers opt in (Nepal roadmap N9)

Revision ID: b7d9f1a3c5e8
Revises: a5c7e9f1b3d6
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7d9f1a3c5e8"
down_revision: str | None = "a5c7e9f1b3d6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _timestamps() -> list[sa.Column[object]]:
    return [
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
    ]


def upgrade() -> None:
    op.create_table(
        "sale_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(140), nullable=False),
        sa.Column("name_en", sa.String(80), nullable=False),
        sa.Column("name_ne", sa.String(80), nullable=True),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.CheckConstraint("ends_at > starts_at", name=op.f("ck_sale_events_ends_after_start")),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_sale_events_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sale_events")),
        sa.UniqueConstraint("slug", name=op.f("uq_sale_events_slug")),
    )
    op.create_table(
        "sale_offers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("offer_id", sa.Uuid(), nullable=False),
        sa.Column("sale_price_paisa", sa.BigInteger(), nullable=False),
        sa.Column("unit_cap", sa.Integer(), nullable=False),
        sa.Column("units_sold", sa.Integer(), server_default="0", nullable=False),
        *_timestamps(),
        sa.CheckConstraint("sale_price_paisa > 0", name=op.f("ck_sale_offers_sale_price_positive")),
        sa.CheckConstraint("unit_cap > 0", name=op.f("ck_sale_offers_unit_cap_positive")),
        sa.CheckConstraint(
            "units_sold >= 0 AND units_sold <= unit_cap",
            name=op.f("ck_sale_offers_units_within_cap"),
        ),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["sale_events.id"],
            name=op.f("fk_sale_offers_event_id_sale_events"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["offer_id"],
            ["offers.id"],
            name=op.f("fk_sale_offers_offer_id_offers"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sale_offers")),
        sa.UniqueConstraint("event_id", "offer_id", name="uq_sale_offers_event_id_offer_id"),
    )
    op.create_index(op.f("ix_sale_offers_event_id"), "sale_offers", ["event_id"])
    op.create_index(op.f("ix_sale_offers_offer_id"), "sale_offers", ["offer_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_sale_offers_offer_id"), table_name="sale_offers")
    op.drop_index(op.f("ix_sale_offers_event_id"), table_name="sale_offers")
    op.drop_table("sale_offers")
    op.drop_table("sale_events")
