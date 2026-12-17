"""measurement_metadata

Revision ID: 20261211_0003
Revises: 20261211_0002
Create Date: 2026-12-11 14:50:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "20261211_0003"
down_revision: Union[str, None] = "20261211_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(inspector, table_name: str, col_name: str) -> bool:
    return any(c["name"] == col_name for c in inspector.get_columns(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "environmental_observations" in inspector.get_table_names():
        if not _has_column(inspector, "environmental_observations", "ph_scale"):
            op.add_column("environmental_observations", sa.Column("ph_scale", sa.String(length=30), nullable=True))
        if not _has_column(inspector, "environmental_observations", "sensor_id"):
            op.add_column("environmental_observations", sa.Column("sensor_id", sa.String(length=120), nullable=True))
        if not _has_column(inspector, "environmental_observations", "do_method"):
            op.add_column("environmental_observations", sa.Column("do_method", sa.String(length=60), nullable=True))
        if not _has_column(inspector, "environmental_observations", "measurement_uncertainty"):
            op.add_column("environmental_observations", sa.Column("measurement_uncertainty", sa.String(length=120), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "environmental_observations" in inspector.get_table_names():
        for col in ("measurement_uncertainty", "do_method", "sensor_id", "ph_scale"):
            if _has_column(inspector, "environmental_observations", col):
                op.drop_column("environmental_observations", col)
