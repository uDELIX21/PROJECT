"""commercial_multitenant_telemetry

Revision ID: 20261211_0004
Revises: 20261211_0003
Create Date: 2026-12-11 15:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "20261211_0004"
down_revision: Union[str, None] = "20261211_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(inspector, table_name: str, col_name: str) -> bool:
    return any(c["name"] == col_name for c in inspector.get_columns(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "organizations" not in tables:
        op.create_table(
            "organizations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(length=180), nullable=False, unique=True),
            sa.Column("slug", sa.String(length=80), nullable=False, unique=True),
            sa.Column("sector", sa.String(length=60), nullable=False, server_default="port_authority"),
            sa.Column("plan_tier", sa.String(length=40), nullable=False, server_default="pilot"),
            sa.Column("alert_email", sa.String(length=255), nullable=True),
            sa.Column("alert_webhook_url", sa.String(length=500), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )

    if "users" in tables and not _has_column(inspector, "users", "organization_id"):
        op.add_column("users", sa.Column("organization_id", sa.Integer(), nullable=True))

    if "monitoring_locations" in tables:
        if not _has_column(inspector, "monitoring_locations", "organization_id"):
            op.add_column("monitoring_locations", sa.Column("organization_id", sa.Integer(), nullable=True))
        if not _has_column(inspector, "monitoring_locations", "visibility"):
            op.add_column("monitoring_locations", sa.Column("visibility", sa.String(length=20), nullable=False, server_default="public"))

    if "environmental_observations" in tables:
        if not _has_column(inspector, "environmental_observations", "organization_id"):
            op.add_column("environmental_observations", sa.Column("organization_id", sa.Integer(), nullable=True))
        if not _has_column(inspector, "environmental_observations", "visibility"):
            op.add_column("environmental_observations", sa.Column("visibility", sa.String(length=20), nullable=False, server_default="public"))

    if "sensor_devices" not in tables:
        op.create_table(
            "sensor_devices",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("device_uid", sa.String(length=80), nullable=False, unique=True),
            sa.Column("name", sa.String(length=150), nullable=False),
            sa.Column("organization_id", sa.Integer(), nullable=True),
            sa.Column("location_id", sa.Integer(), nullable=False),
            sa.Column("api_key_hash", sa.String(length=128), nullable=False),
            sa.Column("api_key_prefix", sa.String(length=24), nullable=False),
            sa.Column("protocol", sa.String(length=40), nullable=False, server_default="http_webhook"),
            sa.Column("last_seen_at", sa.DateTime(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )

    if "alert_events" not in tables:
        op.create_table(
            "alert_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), nullable=True),
            sa.Column("location_id", sa.Integer(), nullable=False),
            sa.Column("observation_id", sa.Integer(), nullable=True),
            sa.Column("severity", sa.String(length=20), nullable=False, server_default="warning"),
            sa.Column("parameter", sa.String(length=80), nullable=False),
            sa.Column("recorded_value", sa.String(length=80), nullable=False),
            sa.Column("threshold_rule", sa.String(length=255), nullable=False),
            sa.Column("channel", sa.String(length=40), nullable=False, server_default="in_app"),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
            sa.Column("acknowledged_by_id", sa.Integer(), nullable=True),
            sa.Column("acknowledged_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "alert_events" in tables:
        op.drop_table("alert_events")
    if "sensor_devices" in tables:
        op.drop_table("sensor_devices")
    if "organizations" in tables:
        op.drop_table("organizations")
