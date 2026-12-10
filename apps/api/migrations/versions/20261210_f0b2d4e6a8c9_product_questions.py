"""product questions: questions about products and answers by sellers or admins (M7)

Revision ID: f0b2d4e6a8c9
Revises: e8a0c2d4f6b7
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f0b2d4e6a8c9"
down_revision: str | None = "e8a0c2d4f6b7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STATUS = sa.Enum(
    "published", "hidden", name="qa_status", native_enum=False, length=10, create_constraint=False
)


def upgrade() -> None:
    op.create_table(
        "product_questions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("asker_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status", _STATUS, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["asker_id"],
            ["users.id"],
            name=op.f("fk_product_questions_asker_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_product_questions_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_questions")),
    )
    op.create_index(
        op.f("ix_product_questions_asker_id"), "product_questions", ["asker_id"], unique=False
    )
    op.create_index(
        "ix_product_questions_product_created",
        "product_questions",
        ["product_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "product_answers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("question_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("author_role", sa.String(10), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status", _STATUS, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["users.id"],
            name=op.f("fk_product_answers_author_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["product_questions.id"],
            name=op.f("fk_product_answers_question_id_product_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_answers")),
    )
    op.create_index(
        op.f("ix_product_answers_question_id"), "product_answers", ["question_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_product_answers_question_id"), table_name="product_answers")
    op.drop_table("product_answers")
    op.drop_index("ix_product_questions_product_created", table_name="product_questions")
    op.drop_index(op.f("ix_product_questions_asker_id"), table_name="product_questions")
    op.drop_table("product_questions")
