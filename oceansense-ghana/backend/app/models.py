from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(180), nullable=False, unique=True)
    slug = Column(String(80), nullable=False, unique=True, index=True)
    sector = Column(String(60), nullable=False, default="port_authority")
    plan_tier = Column(String(40), nullable=False, default="pilot")
    alert_email = Column(String(255), nullable=True)
    alert_webhook_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), nullable=False, unique=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, default="researcher")
    account_status = Column(String(32), nullable=False, default="active")
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    observations = relationship("EnvironmentalObservation", back_populates="researcher")
    reviewed_incidents = relationship("IncidentReport", back_populates="reviewer")
    observation_audits = relationship("ObservationAuditLog", back_populates="user")
    system_audits = relationship("SystemAuditLog", back_populates="user")

    __table_args__ = (
        CheckConstraint("role IN ('public', 'researcher', 'admin')", name="ck_users_role"),
        CheckConstraint("account_status IN ('active', 'suspended')", name="ck_users_status"),
    )


class MonitoringLocation(Base):
    __tablename__ = "monitoring_locations"

    id = Column(Integer, primary_key=True, index=True)
    location_name = Column(String(180), nullable=False, unique=True)
    region = Column(String(120), nullable=False, index=True)
    description = Column(Text, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    is_demonstration = Column(Boolean, nullable=False, default=False)
    has_active_sensor = Column(Boolean, nullable=False, default=False)
    sampling_frequency = Column(String(80), nullable=True)
    next_expected_at = Column(DateTime(timezone=True), nullable=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    visibility = Column(String(20), nullable=False, default="public", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    observations = relationship(
        "EnvironmentalObservation",
        back_populates="location",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_loc_lat"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_loc_lon"),
    )


class EnvironmentalObservation(Base):
    __tablename__ = "environmental_observations"

    id = Column(Integer, primary_key=True, index=True)
    observation_code = Column(String(40), nullable=False, unique=True, index=True)
    location_id = Column(
        Integer,
        ForeignKey("monitoring_locations.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    observation_date = Column(DateTime(timezone=True), nullable=False, index=True)
    ph = Column(Float, nullable=True)
    temperature = Column(Float, nullable=True)
    salinity = Column(Float, nullable=True)
    dissolved_oxygen = Column(Float, nullable=True)
    measurement_method = Column(String(200), nullable=False)
    instrument = Column(String(200), nullable=False)
    calibration_date = Column(DateTime(timezone=True), nullable=True)
    sampling_depth_m = Column(Float, nullable=True)
    collection_conditions = Column(String(255), nullable=True)
    qc_status = Column(String(40), nullable=False, default="pending_qc")
    ph_scale = Column(String(30), nullable=True)
    sensor_id = Column(String(120), nullable=True)
    do_method = Column(String(60), nullable=True)
    measurement_uncertainty = Column(String(120), nullable=True)
    data_source = Column(String(255), nullable=False)
    provenance_type = Column(String(40), nullable=False, index=True)
    researcher_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    verification_status = Column(String(32), nullable=False, default="unreviewed", index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    visibility = Column(String(20), nullable=False, default="public", index=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    location = relationship("MonitoringLocation", back_populates="observations")
    researcher = relationship("User", back_populates="observations")
    audit_logs = relationship(
        "ObservationAuditLog",
        back_populates="observation",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        CheckConstraint(
            "provenance_type IN ('manually_entered', 'external_dataset', 'instrument_generated', 'simulated_demo')",
            name="ck_obs_provenance",
        ),
        CheckConstraint(
            "verification_status IN ('unreviewed', 'under_review', 'validated', 'rejected')",
            name="ck_obs_status",
        ),
        Index("ix_obs_loc_date", "location_id", "observation_date"),
    )


class IncidentReport(Base):
    __tablename__ = "incident_reports"

    id = Column(Integer, primary_key=True, index=True)
    reference_number = Column(String(40), nullable=False, unique=True, index=True)
    title = Column(String(200), nullable=False)
    category = Column(String(80), nullable=False, index=True)
    description = Column(Text, nullable=False)
    location_description = Column(String(255), nullable=False)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    incident_date = Column(DateTime(timezone=True), nullable=False, index=True)
    contact_information = Column(String(255), nullable=True)
    status = Column(String(32), nullable=False, default="submitted", index=True)
    reviewer_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    internal_notes = Column(Text, nullable=True)
    linked_parent_ref = Column(String(40), nullable=True, index=True)
    is_demonstration = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    reviewer = relationship("User", back_populates="reviewed_incidents")
    attachments = relationship(
        "IncidentAttachment",
        back_populates="incident",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        CheckConstraint(
            "category IN ("
            "'Marine plastic pollution', "
            "'Oil pollution or suspected oil spills', "
            "'Illegal dumping', "
            "'Dead marine animals', "
            "'Destructive fishing activities', "
            "'Coastal habitat degradation', "
            "'Other marine environmental concerns'"
            ")",
            name="ck_incident_category",
        ),
        CheckConstraint(
            "status IN ('submitted', 'under_review', 'verified', 'rejected', 'resolved')",
            name="ck_incident_status",
        ),
    )


class IncidentAttachment(Base):
    __tablename__ = "incident_attachments"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(
        Integer,
        ForeignKey("incident_reports.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    stored_filename = Column(String(255), nullable=False, unique=True)
    original_filename = Column(String(255), nullable=False)
    file_type = Column(String(100), nullable=False)
    file_size_bytes = Column(Integer, nullable=False, default=0)
    uploaded_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    incident = relationship("IncidentReport", back_populates="attachments")


class ObservationAuditLog(Base):
    __tablename__ = "observation_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    observation_id = Column(
        Integer,
        ForeignKey("environmental_observations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    action = Column(String(80), nullable=False)
    previous_values = Column(Text, nullable=True)
    new_values = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    observation = relationship("EnvironmentalObservation", back_populates="audit_logs")
    user = relationship("User", back_populates="observation_audits")


class SystemAuditLog(Base):
    __tablename__ = "system_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    action = Column(String(100), nullable=False, index=True)
    affected_record = Column(String(150), nullable=False)
    description = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    user = relationship("User", back_populates="system_audits")


class CommunityMessage(Base):
    __tablename__ = "community_messages"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    author_name = Column(String(150), nullable=False)
    author_role = Column(String(32), nullable=False, default="public")
    topic = Column(String(60), nullable=False, default="General", index=True)
    reply_to_id = Column(Integer, nullable=True)
    reply_to_author = Column(String(150), nullable=True)
    linked_ref = Column(String(120), nullable=True)
    is_pinned = Column(Boolean, nullable=False, default=False)
    helpful_count = Column(Integer, nullable=False, default=0)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class CommunityHelpfulVote(Base):
    __tablename__ = "community_helpful_votes"

    id = Column(Integer, primary_key=True, index=True)
    message_id = Column(
        Integer,
        ForeignKey("community_messages.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class SensorDevice(Base):
    __tablename__ = "sensor_devices"

    id = Column(Integer, primary_key=True, index=True)
    device_uid = Column(String(80), nullable=False, unique=True, index=True)
    name = Column(String(150), nullable=False)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    location_id = Column(Integer, ForeignKey("monitoring_locations.id", ondelete="CASCADE"), nullable=False, index=True)
    api_key_hash = Column(String(128), nullable=False)
    api_key_prefix = Column(String(24), nullable=False)
    protocol = Column(String(40), nullable=False, default="http_webhook")
    last_seen_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class AlertEvent(Base):
    __tablename__ = "alert_events"

    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    location_id = Column(Integer, ForeignKey("monitoring_locations.id", ondelete="CASCADE"), nullable=False, index=True)
    observation_id = Column(Integer, ForeignKey("environmental_observations.id", ondelete="SET NULL"), nullable=True, index=True)
    severity = Column(String(20), nullable=False, default="warning")
    parameter = Column(String(80), nullable=False)
    recorded_value = Column(String(80), nullable=False)
    threshold_rule = Column(String(255), nullable=False)
    channel = Column(String(40), nullable=False, default="in_app")
    status = Column(String(24), nullable=False, default="open", index=True)
    acknowledged_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class ResearchDocument(Base):
    __tablename__ = "research_documents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    source_attribution = Column(String(255), nullable=False)
    topic = Column(String(100), nullable=False, index=True)
    year_range = Column(String(64), nullable=False, default="1970–2025")
    content = Column(Text, nullable=False)
    is_seeded = Column(Boolean, nullable=False, default=False)
    uploaded_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
