"""media files: uploaded listing and review photos (ADR 0023)

Revision ID: a7c9e1f3b5d8
Revises: f3a5c7e9b1d4
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a7c9e1f3b5d8"
down_revision: str | None = "f3a5c7e9b1d4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

purpose = postgresql.ENUM("product", "review", name="media_purpose", create_type=False)
status = postgresql.ENUM("pending", "attached", name="media_status", create_type=False)


def upgrade() -> None:
    purpose.create(op.get_bind(), checkfirst=True)
    status.create(op.get_bind(), checkfirst=True)
    op.create_table(
        "media_files",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("purpose", purpose, nullable=False),
        sa.Column("status", status, server_default="pending", nullable=False),
        sa.Column("width", sa.SmallInteger(), nullable=False),
        sa.Column("height", sa.SmallInteger(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_media_files_owner_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_media_files")),
    )
    op.create_index(op.f("ix_media_files_owner_id"), "media_files", ["owner_id"])
    op.create_index(
        "ix_media_files_pending",
        "media_files",
        ["created_at"],
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.add_column("products", sa.Column("created_by_seller_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_products_created_by_seller_id_users"),
        "products",
        "users",
        ["created_by_seller_id"],
        ["id"],
        ondelete="SET NULL",
    )
    # Products listed with "New listing" before this change: the seller of their only offer.
    op.execute(
        """
        UPDATE products p SET created_by_seller_id = o.seller_id
        FROM product_variants v JOIN offers o ON o.variant_id = v.id
        WHERE v.product_id = p.id AND p.attributes ->> 'listed_by' = 'seller'
        """
    )
    op.add_column(
        "reviews",
        sa.Column(
            "photos", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_column("reviews", "photos")
    op.drop_constraint(
        op.f("fk_products_created_by_seller_id_users"), "products", type_="foreignkey"
    )
    op.drop_column("products", "created_by_seller_id")
    op.drop_index("ix_media_files_pending", table_name="media_files")
    op.drop_index(op.f("ix_media_files_owner_id"), table_name="media_files")
    op.drop_table("media_files")
    status.drop(op.get_bind(), checkfirst=True)
    purpose.drop(op.get_bind(), checkfirst=True)
