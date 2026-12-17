from datetime import datetime
from typing import Any, List, Optional
from pydantic import BaseModel, Field, validator


def validate_password_strength(v: str) -> str:
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not any(c.isdigit() for c in v):
        raise ValueError("Password must include at least one number.")
    if not any(c.isalpha() for c in v):
        raise ValueError("Password must include at least one letter.")
    return v


def validate_observation_measurements(
    ph: Optional[float],
    temperature: Optional[float],
    salinity: Optional[float],
    dissolved_oxygen: Optional[float],
    sampling_depth_m: Optional[float] = None,
) -> None:
    if ph is None and temperature is None and salinity is None and dissolved_oxygen is None:
        raise ValueError("Provide at least one water quality measurement (pH, temperature, salinity, or dissolved oxygen).")
    if ph is not None and not (0.0 <= ph <= 14.0):
        raise ValueError("pH must be between 0.0 and 14.0.")
    if temperature is not None and not (-5.0 <= temperature <= 50.0):
        raise ValueError("Temperature must be between -5.0 and 50.0 °C.")
    if salinity is not None and not (0.0 <= salinity <= 60.0):
        raise ValueError("Salinity must be between 0.0 and 60.0 PSU.")
    if dissolved_oxygen is not None and not (0.0 <= dissolved_oxygen <= 30.0):
        raise ValueError("Dissolved oxygen must be between 0.0 and 30.0 mg/L.")
    if sampling_depth_m is not None and not (0.0 <= sampling_depth_m <= 5000.0):
        raise ValueError("Sampling depth must be between 0.0 and 5000.0 m.")


# --- Auth & Users ---

class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=200)


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)

    @validator("email")
    def validate_email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Please enter a valid email address.")
        return v

    @validator("password")
    def validate_pw(cls, v: str) -> str:
        return validate_password_strength(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=200)
    new_password: str = Field(..., min_length=8, max_length=200)

    @validator("new_password")
    def validate_new_pw(cls, v: str) -> str:
        return validate_password_strength(v)


class UserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    account_status: str
    organization_id: Optional[int] = None
    created_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    role: str = Field("researcher")
    organization_id: Optional[int] = None

    @validator("email")
    def validate_email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Please enter a valid email address.")
        return v

    @validator("password")
    def validate_pw(cls, v: str) -> str:
        return validate_password_strength(v)

    @validator("role")
    def validate_role(cls, v: str) -> str:
        if v not in ("public", "researcher", "admin"):
            raise ValueError("Role must be 'public', 'researcher', or 'admin'.")
        return v


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    role: Optional[str] = None
    account_status: Optional[str] = None
    password: Optional[str] = Field(None, min_length=8, max_length=200)

    @validator("role")
    def validate_role(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in ("public", "researcher", "admin"):
            raise ValueError("Role must be 'public', 'researcher', or 'admin'.")
        return v

    @validator("password")
    def validate_pw(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            return validate_password_strength(v)
        return v

    @validator("account_status")
    def validate_status(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in ("active", "suspended"):
            raise ValueError("Account status must be 'active' or 'suspended'.")
        return v


# --- Monitoring Locations ---

class LocationCreate(BaseModel):
    location_name: str = Field(..., min_length=2, max_length=180)
    region: str = Field(..., min_length=2, max_length=120)
    description: str = Field(..., min_length=5, max_length=2000)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    is_demonstration: bool = False
    has_active_sensor: bool = False
    sampling_frequency: Optional[str] = Field(None, max_length=80)
    next_expected_at: Optional[datetime] = None
    organization_id: Optional[int] = None
    visibility: str = Field("public")


class LocationUpdate(BaseModel):
    location_name: Optional[str] = Field(None, min_length=2, max_length=180)
    region: Optional[str] = Field(None, min_length=2, max_length=120)
    description: Optional[str] = Field(None, min_length=5, max_length=2000)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    is_demonstration: Optional[bool] = None
    has_active_sensor: Optional[bool] = None
    sampling_frequency: Optional[str] = Field(None, max_length=80)
    next_expected_at: Optional[datetime] = None
    organization_id: Optional[int] = None
    visibility: str = Field("public")


class ObservationBrief(BaseModel):
    id: int
    observation_code: str
    observation_date: datetime
    ph: Optional[float]
    temperature: Optional[float]
    salinity: Optional[float]
    dissolved_oxygen: Optional[float]
    provenance_type: str
    verification_status: str

    class Config:
        orm_mode = True
        from_attributes = True


class LocationOut(BaseModel):
    id: int
    location_name: str
    region: str
    description: str
    latitude: float
    longitude: float
    is_demonstration: bool
    has_active_sensor: bool
    sampling_frequency: Optional[str] = None
    next_expected_at: Optional[datetime] = None
    organization_id: Optional[int] = None
    visibility: str = "public"
    created_at: datetime
    observation_count: int = 0
    latest_approved_observation: Optional[ObservationBrief] = None

    class Config:
        orm_mode = True
        from_attributes = True


# --- Environmental Observations ---

PROVENANCE_TYPES = (
    "manually_entered",
    "external_dataset",
    "instrument_generated",
    "simulated_demo",
)

VERIFICATION_STATUSES = (
    "unreviewed",
    "under_review",
    "validated",
    "rejected",
)

QC_STATUSES = (
    "pending_qc",
    "passed",
    "flagged",
    "failed",
)


class ObservationCreate(BaseModel):
    location_id: int
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    observation_date: datetime
    ph: Optional[float] = Field(None, ge=0.0, le=14.0)
    temperature: Optional[float] = Field(None, ge=-5.0, le=50.0)
    salinity: Optional[float] = Field(None, ge=0.0, le=60.0)
    dissolved_oxygen: Optional[float] = Field(None, ge=0.0, le=30.0)
    measurement_method: str = Field(..., min_length=2, max_length=200)
    instrument: str = Field(..., min_length=2, max_length=200)
    data_source: str = Field(..., min_length=2, max_length=255)
    provenance_type: str = Field("manually_entered")
    calibration_date: Optional[datetime] = None
    sampling_depth_m: Optional[float] = Field(None, ge=0.0, le=5000.0)
    collection_conditions: Optional[str] = Field(None, max_length=255)
    qc_status: str = Field("pending_qc")
    ph_scale: Optional[str] = Field(None, max_length=30)
    sensor_id: Optional[str] = Field(None, max_length=120)
    do_method: Optional[str] = Field(None, max_length=60)
    measurement_uncertainty: Optional[str] = Field(None, max_length=120)
    notes: Optional[str] = Field(None, max_length=3000)

    @validator("provenance_type")
    def validate_provenance(cls, v: str) -> str:
        if v not in PROVENANCE_TYPES:
            raise ValueError(f"Provenance type must be one of: {', '.join(PROVENANCE_TYPES)}")
        return v

    @validator("qc_status")
    def validate_qc_status(cls, v: str) -> str:
        if v not in QC_STATUSES:
            raise ValueError(f"QC status must be one of: {', '.join(QC_STATUSES)}")
        return v

    @validator("dissolved_oxygen", always=True)
    def at_least_one_measurement(cls, v, values):
        if (
            values.get("ph") is None
            and values.get("temperature") is None
            and values.get("salinity") is None
            and v is None
        ):
            raise ValueError("Provide at least one water quality measurement (pH, temperature, salinity, or dissolved oxygen).")
        return v


class ObservationUpdate(BaseModel):
    location_id: Optional[int] = None
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    observation_date: Optional[datetime] = None
    ph: Optional[float] = Field(None, ge=0.0, le=14.0)
    temperature: Optional[float] = Field(None, ge=-5.0, le=50.0)
    salinity: Optional[float] = Field(None, ge=0.0, le=60.0)
    dissolved_oxygen: Optional[float] = Field(None, ge=0.0, le=30.0)
    measurement_method: Optional[str] = Field(None, min_length=2, max_length=200)
    instrument: Optional[str] = Field(None, min_length=2, max_length=200)
    data_source: Optional[str] = Field(None, min_length=2, max_length=255)
    provenance_type: Optional[str] = None
    calibration_date: Optional[datetime] = None
    sampling_depth_m: Optional[float] = Field(None, ge=0.0, le=5000.0)
    collection_conditions: Optional[str] = Field(None, max_length=255)
    qc_status: Optional[str] = None
    ph_scale: Optional[str] = Field(None, max_length=30)
    sensor_id: Optional[str] = Field(None, max_length=120)
    do_method: Optional[str] = Field(None, max_length=60)
    measurement_uncertainty: Optional[str] = Field(None, max_length=120)
    notes: Optional[str] = Field(None, max_length=3000)

    @validator("provenance_type")
    def validate_provenance(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in PROVENANCE_TYPES:
            raise ValueError(f"Provenance type must be one of: {', '.join(PROVENANCE_TYPES)}")
        return v

    @validator("qc_status")
    def validate_qc_status(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in QC_STATUSES:
            raise ValueError(f"QC status must be one of: {', '.join(QC_STATUSES)}")
        return v


class ObservationStatusUpdate(BaseModel):
    verification_status: str
    review_note: Optional[str] = Field(None, max_length=1000)

    @validator("verification_status")
    def validate_status(cls, v: str) -> str:
        if v not in VERIFICATION_STATUSES:
            raise ValueError(f"Status must be one of: {', '.join(VERIFICATION_STATUSES)}")
        return v


class ObservationOut(BaseModel):
    id: int
    observation_code: str
    location_id: int
    location_name: str = ""
    region: str = ""
    location_is_demonstration: bool = False
    latitude: Optional[float]
    longitude: Optional[float]
    observation_date: datetime
    ph: Optional[float]
    temperature: Optional[float]
    salinity: Optional[float]
    dissolved_oxygen: Optional[float]
    measurement_method: str
    instrument: str
    calibration_date: Optional[datetime] = None
    sampling_depth_m: Optional[float] = None
    collection_conditions: Optional[str] = None
    qc_status: str = "pending_qc"
    ph_scale: Optional[str] = None
    sensor_id: Optional[str] = None
    do_method: Optional[str] = None
    measurement_uncertainty: Optional[str] = None
    data_source: str
    provenance_type: str
    researcher_id: Optional[int]
    researcher_name: Optional[str] = None
    verification_status: str
    organization_id: Optional[int] = None
    visibility: str = "public"
    notes: Optional[str]
    anomaly_flags: List[str] = []
    created_at: datetime
    updated_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class ObservationAuditOut(BaseModel):
    id: int
    observation_id: int
    user_id: Optional[int]
    user_name: Optional[str] = None
    action: str
    previous_values: Optional[str]
    new_values: Optional[str]
    created_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


# --- Incident Reports ---

INCIDENT_CATEGORIES = (
    "Marine plastic pollution",
    "Oil pollution or suspected oil spills",
    "Illegal dumping",
    "Dead marine animals",
    "Destructive fishing activities",
    "Coastal habitat degradation",
    "Other marine environmental concerns",
)

INCIDENT_STATUSES = (
    "submitted",
    "under_review",
    "verified",
    "rejected",
    "resolved",
)


class AttachmentOut(BaseModel):
    id: int
    original_filename: str
    file_type: str
    file_size_bytes: int
    uploaded_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class IncidentPublicOut(BaseModel):
    id: int
    reference_number: str
    title: str
    category: str
    description: str
    location_description: str
    latitude: Optional[float]
    longitude: Optional[float]
    incident_date: datetime
    status: str
    linked_parent_ref: Optional[str] = None
    is_demonstration: bool
    attachments: List[AttachmentOut] = []
    created_at: datetime
    updated_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class IncidentAdminOut(IncidentPublicOut):
    contact_information: Optional[str]
    reviewer_id: Optional[int]
    reviewer_name: Optional[str] = None
    internal_notes: Optional[str]


class IncidentSubmitResponse(BaseModel):
    reference_number: str
    status: str
    duplicate_warning: Optional[str] = None
    incident: IncidentPublicOut


class IncidentReviewUpdate(BaseModel):
    status: str
    internal_notes: Optional[str] = Field(None, max_length=3000)
    linked_parent_ref: Optional[str] = Field(None, max_length=40)

    @validator("status")
    def validate_status(cls, v: str) -> str:
        if v not in INCIDENT_STATUSES:
            raise ValueError(f"Status must be one of: {', '.join(INCIDENT_STATUSES)}")
        return v


class IncidentHistoryItem(BaseModel):
    id: int
    action: str
    summary: str
    actor_role: Optional[str] = None
    timestamp: datetime


class IncidentHistoryResponse(BaseModel):
    reference_number: str
    linked_parent_ref: Optional[str] = None
    linked_duplicates: List[str] = []
    timeline: List[IncidentHistoryItem] = []


# --- System Audit & Admin ---

class SystemAuditOut(BaseModel):
    id: int
    user_id: Optional[int]
    user_name: Optional[str] = None
    action: str
    affected_record: str
    description: str
    created_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class BackupInfo(BaseModel):
    filename: str
    size_bytes: int
    created_at: datetime


# --- Commercial Multi-Tenant, Telemetry & Alerting ---

class OrganizationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    sector: str = Field("port_authority", max_length=60)
    plan_tier: str = Field("pilot", max_length=40)
    alert_email: Optional[str] = Field(None, max_length=255)
    alert_webhook_url: Optional[str] = Field(None, max_length=500)


class OrganizationOut(BaseModel):
    id: int
    name: str
    slug: str
    sector: str
    plan_tier: str
    alert_email: Optional[str] = None
    alert_webhook_url: Optional[str] = None
    is_active: bool
    created_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class SensorDeviceCreate(BaseModel):
    device_uid: str = Field(..., min_length=3, max_length=80)
    name: str = Field(..., min_length=2, max_length=150)
    location_id: int
    protocol: str = Field("http_webhook", max_length=40)


class SensorDeviceOut(BaseModel):
    id: int
    device_uid: str
    name: str
    organization_id: Optional[int] = None
    location_id: int
    location_name: str = ""
    api_key_prefix: str
    protocol: str
    last_seen_at: Optional[datetime] = None
    is_active: bool
    created_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True


class SensorDeviceCreatedOut(SensorDeviceOut):
    api_key: str


class TelemetryIngestPayload(BaseModel):
    observation_date: Optional[datetime] = None
    ph: Optional[float] = Field(None, ge=0.0, le=14.0)
    temperature: Optional[float] = Field(None, ge=-5.0, le=50.0)
    salinity: Optional[float] = Field(None, ge=0.0, le=60.0)
    dissolved_oxygen: Optional[float] = Field(None, ge=0.0, le=30.0)
    sampling_depth_m: Optional[float] = Field(None, ge=0.0, le=5000.0)
    ph_scale: Optional[str] = Field("total", max_length=30)
    do_method: Optional[str] = Field("optical", max_length=60)
    measurement_uncertainty: Optional[str] = Field(None, max_length=120)
    collection_conditions: Optional[str] = Field(None, max_length=255)
    notes: Optional[str] = Field(None, max_length=1000)


class AlertEventOut(BaseModel):
    id: int
    organization_id: Optional[int] = None
    location_id: int
    location_name: str = ""
    observation_id: Optional[int] = None
    severity: str
    parameter: str
    recorded_value: str
    threshold_rule: str
    channel: str
    status: str
    acknowledged_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        orm_mode = True
        from_attributes = True
