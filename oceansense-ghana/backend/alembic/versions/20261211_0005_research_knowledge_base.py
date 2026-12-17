"""add research_documents table for 50-year marine research knowledge base

Revision ID: 20261211_0005
Revises: 20261211_0004
Create Date: 2026-12-11
"""
from alembic import op
import sqlalchemy as sa


revision = "20261211_0005"
down_revision = "20261211_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "research_documents",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("source_attribution", sa.String(length=255), nullable=False),
        sa.Column("topic", sa.String(length=100), nullable=False),
        sa.Column("year_range", sa.String(length=64), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("is_seeded", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("uploaded_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["uploaded_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_research_documents_id", "research_documents", ["id"], unique=False)
    op.create_index("ix_research_documents_topic", "research_documents", ["topic"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_research_documents_topic", table_name="research_documents")
    op.drop_index("ix_research_documents_id", table_name="research_documents")
    op.drop_table("research_documents")
