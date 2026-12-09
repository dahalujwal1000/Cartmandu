"""coupons, checkouts.coupon_id and the promotion ledger account

Revision ID: f2c8d4a6b1e3
Revises: e5b7a3d1c9f2
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f2c8d4a6b1e3"
down_revision: str | None = "e5b7a3d1c9f2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "coupons",
        sa.Column("code", sa.String(length=20), nullable=False),
        sa.Column("kind", sa.Enum("percent", "fixed", name="coupon_kind"), nullable=False),
        sa.Column("value", sa.BigInteger(), nullable=False),
        sa.Column("max_discount_paisa", sa.BigInteger(), nullable=True),
        sa.Column("min_order_paisa", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("valid_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("max_uses", sa.Integer(), nullable=True),
        sa.Column("once_per_shopper", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("first_order_only", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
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
        sa.CheckConstraint(
            "(kind = 'percent' AND value BETWEEN 1 AND 100) OR (kind = 'fixed' AND value > 0)",
            name=op.f("ck_coupons_value_range"),
        ),
        sa.CheckConstraint(
            "max_discount_paisa IS NULL OR (kind = 'percent' AND max_discount_paisa > 0)",
            name=op.f("ck_coupons_cap_for_percent"),
        ),
        sa.CheckConstraint("min_order_paisa >= 0", name=op.f("ck_coupons_min_order_not_negative")),
        sa.CheckConstraint(
            "max_uses IS NULL OR max_uses > 0", name=op.f("ck_coupons_max_uses_positive")
        ),
        sa.CheckConstraint(
            "valid_to IS NULL OR valid_to > valid_from", name=op.f("ck_coupons_valid_window")
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_coupons_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_coupons")),
        sa.UniqueConstraint("code", name=op.f("uq_coupons_code")),
    )
    op.add_column("checkouts", sa.Column("coupon_id", sa.Uuid(), nullable=True))
    op.add_column("checkouts", sa.Column("coupon_code", sa.String(length=20), nullable=True))
    op.create_foreign_key(
        op.f("fk_checkouts_coupon_id_coupons"),
        "checkouts",
        "coupons",
        ["coupon_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index(op.f("ix_checkouts_coupon_id"), "checkouts", ["coupon_id"], unique=False)
    # Postgres 12+ allows this inside the migration's transaction (the value is not used in it).
    op.execute("ALTER TYPE ledger_account ADD VALUE IF NOT EXISTS 'promotion'")


def downgrade() -> None:
    # The 'promotion' value stays in the ledger_account enum: Postgres cannot drop an enum value,
    # and nothing else depends on it.
    op.drop_index(op.f("ix_checkouts_coupon_id"), table_name="checkouts")
    op.drop_constraint(op.f("fk_checkouts_coupon_id_coupons"), "checkouts", type_="foreignkey")
    op.drop_column("checkouts", "coupon_code")
    op.drop_column("checkouts", "coupon_id")
    op.drop_table("coupons")
    sa.Enum(name="coupon_kind").drop(op.get_bind(), checkfirst=True)
