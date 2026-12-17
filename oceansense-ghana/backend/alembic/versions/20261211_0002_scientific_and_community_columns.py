"""scientific_and_community_columns

Revision ID: 20261211_0002
Revises: 20b892391192
Create Date: 2026-12-11 13:10:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "20261211_0002"
down_revision: Union[str, None] = "20b892391192"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(inspector, table_name: str, col_name: str) -> bool:
    return any(c["name"] == col_name for c in inspector.get_columns(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "monitoring_locations" in tables:
        if not _has_column(inspector, "monitoring_locations", "sampling_frequency"):
            op.add_column("monitoring_locations", sa.Column("sampling_frequency", sa.String(length=80), nullable=True))
        if not _has_column(inspector, "monitoring_locations", "next_expected_at"):
            op.add_column("monitoring_locations", sa.Column("next_expected_at", sa.DateTime(), nullable=True))

    if "environmental_observations" in tables:
        if not _has_column(inspector, "environmental_observations", "calibration_date"):
            op.add_column("environmental_observations", sa.Column("calibration_date", sa.DateTime(), nullable=True))
        if not _has_column(inspector, "environmental_observations", "sampling_depth_m"):
            op.add_column("environmental_observations", sa.Column("sampling_depth_m", sa.Float(), nullable=True))
        if not _has_column(inspector, "environmental_observations", "collection_conditions"):
            op.add_column("environmental_observations", sa.Column("collection_conditions", sa.String(length=255), nullable=True))
        if not _has_column(inspector, "environmental_observations", "qc_status"):
            op.add_column("environmental_observations", sa.Column("qc_status", sa.String(length=30), nullable=False, server_default="pending_qc"))

    if "incident_reports" in tables:
        if not _has_column(inspector, "incident_reports", "linked_parent_ref"):
            op.add_column("incident_reports", sa.Column("linked_parent_ref", sa.String(length=32), nullable=True))

    if "community_messages" not in tables:
        op.create_table(
            "community_messages",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("author_name", sa.String(length=120), nullable=False),
            sa.Column("author_role", sa.String(length=30), nullable=False, server_default="public"),
            sa.Column("category", sa.String(length=40), nullable=False, server_default="observation"),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("parent_id", sa.Integer(), sa.ForeignKey("community_messages.id", ondelete="CASCADE"), nullable=True),
            sa.Column("is_pinned", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("helpful_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "community_messages" in tables:
        op.drop_table("community_messages")
    if "incident_reports" in tables and _has_column(inspector, "incident_reports", "linked_parent_ref"):
        op.drop_column("incident_reports", "linked_parent_ref")
    if "environmental_observations" in tables:
        for col in ("qc_status", "collection_conditions", "sampling_depth_m", "calibration_date"):
            if _has_column(inspector, "environmental_observations", col):
                op.drop_column("environmental_observations", col)
    if "monitoring_locations" in tables:
        for col in ("next_expected_at", "sampling_frequency"):
            if _has_column(inspector, "monitoring_locations", col):
                op.drop_column("monitoring_locations", col)
