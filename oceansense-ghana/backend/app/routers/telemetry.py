import hashlib
import re
import secrets
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    AlertEvent,
    EnvironmentalObservation,
    MonitoringLocation,
    Organization,
    SensorDevice,
    User,
)
from app.schemas import (
    AlertEventOut,
    OrganizationCreate,
    OrganizationOut,
    SensorDeviceCreate,
    SensorDeviceCreatedOut,
    SensorDeviceOut,
    TelemetryIngestPayload,
    validate_observation_measurements,
)
from app.security import require_admin, require_researcher_or_admin
from app.utils import (
    compute_structured_anomaly_flags,
    generate_observation_code,
    log_observation_audit,
    log_system_audit,
    obs_snapshot,
)

router = APIRouter(prefix="/api", tags=["Commercial Multi-Tenant, Telemetry & Alerts"])


def _hash_device_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return base or f"org-{secrets.token_hex(2)}"


def create_alerts_for_observation(db: Session, obs: EnvironmentalObservation) -> int:
    """Evaluate structured screening flags on an observation and record AlertEvent rows."""
    flags = compute_structured_anomaly_flags(obs)
    if not flags:
        return 0

    created = 0
    for f in flags:
        param = f.get("parameter", "Water Quality")
        severity = "critical" if param in ("Dissolved Oxygen", "Seawater pH") else "warning"
        alert = AlertEvent(
            organization_id=obs.organization_id,
            location_id=obs.location_id,
            observation_id=obs.id,
            severity=severity,
            parameter=param,
            recorded_value=f.get("recorded_value", ""),
            threshold_rule=f.get("rule", ""),
            channel="in_app",
            status="open",
        )
        db.add(alert)
        created += 1
    return created


# --- Organizations ---

@router.get("/organizations", response_model=List[OrganizationOut])
def list_organizations(
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Organization).order_by(Organization.name.asc())
    if user.role != "admin":
        if user.organization_id is None:
            return []
        q = q.filter(Organization.id == user.organization_id)
    return q.all()


@router.post("/organizations", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    slug = _slugify(payload.name)
    if db.query(Organization).filter((Organization.name == payload.name.strip()) | (Organization.slug == slug)).first():
        raise HTTPException(status_code=409, detail="An organization with this name or slug already exists.")

    org = Organization(
        name=payload.name.strip(),
        slug=slug,
        sector=payload.sector.strip(),
        plan_tier=payload.plan_tier.strip(),
        alert_email=payload.alert_email.strip() if payload.alert_email else None,
        alert_webhook_url=payload.alert_webhook_url.strip() if payload.alert_webhook_url else None,
        is_active=True,
    )
    db.add(org)
    db.flush()
    log_system_audit(
        db,
        user_id=admin.id,
        action="ORGANIZATION_CREATED",
        affected_record=f"org:{org.slug}",
        description=f"Admin {admin.email} created organization '{org.name}' ({org.sector}, {org.plan_tier}).",
    )
    db.commit()
    db.refresh(org)
    return org


# --- IoT Sensor Devices ---

@router.get("/telemetry/devices", response_model=List[SensorDeviceOut])
def list_sensor_devices(
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(SensorDevice).order_by(SensorDevice.created_at.desc())
    if user.role != "admin":
        if user.organization_id is None:
            q = q.filter(SensorDevice.organization_id.is_(None))
        else:
            q = q.filter(SensorDevice.organization_id == user.organization_id)
    devices = q.all()
    loc_names = {l.id: l.location_name for l in db.query(MonitoringLocation).all()}
    return [
        SensorDeviceOut(
            id=d.id,
            device_uid=d.device_uid,
            name=d.name,
            organization_id=d.organization_id,
            location_id=d.location_id,
            location_name=loc_names.get(d.location_id, ""),
            api_key_prefix=d.api_key_prefix,
            protocol=d.protocol,
            last_seen_at=d.last_seen_at,
            is_active=d.is_active,
            created_at=d.created_at,
        )
        for d in devices
    ]


@router.post("/telemetry/devices", response_model=SensorDeviceCreatedOut, status_code=status.HTTP_201_CREATED)
def register_sensor_device(
    payload: SensorDeviceCreate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == payload.location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Monitoring location not found.")
    if user.role != "admin" and loc.organization_id != user.organization_id and loc.visibility == "private":
        raise HTTPException(status_code=403, detail="You cannot attach a sensor to another organization's private station.")
    if db.query(SensorDevice).filter(SensorDevice.device_uid == payload.device_uid.strip()).first():
        raise HTTPException(status_code=409, detail="A sensor device with this UID already exists.")

    raw_key = f"osg_dev_{secrets.token_urlsafe(24)}"
    device = SensorDevice(
        device_uid=payload.device_uid.strip(),
        name=payload.name.strip(),
        organization_id=loc.organization_id or user.organization_id,
        location_id=loc.id,
        api_key_hash=_hash_device_key(raw_key),
        api_key_prefix=raw_key[:14],
        protocol=payload.protocol.strip(),
        is_active=True,
    )
    loc.has_active_sensor = True
    db.add(device)
    db.flush()
    log_system_audit(
        db,
        user_id=user.id,
        action="SENSOR_DEVICE_REGISTERED",
        affected_record=f"device:{device.device_uid}",
        description=f"{user.email} registered sensor '{device.name}' ({device.device_uid}) at {loc.location_name}.",
    )
    db.commit()
    db.refresh(device)

    return SensorDeviceCreatedOut(
        id=device.id,
        device_uid=device.device_uid,
        name=device.name,
        organization_id=device.organization_id,
        location_id=device.location_id,
        location_name=loc.location_name,
        api_key_prefix=device.api_key_prefix,
        protocol=device.protocol,
        last_seen_at=device.last_seen_at,
        is_active=device.is_active,
        created_at=device.created_at,
        api_key=raw_key,
    )


@router.patch("/telemetry/devices/{device_id}/toggle", response_model=SensorDeviceOut)
def toggle_sensor_device(
    device_id: int,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    device = db.query(SensorDevice).filter(SensorDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Sensor device not found.")
    if user.role != "admin" and device.organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="Not authorized for this organization's sensor.")
    device.is_active = not bool(device.is_active)
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == device.location_id).first()
    log_system_audit(
        db,
        user_id=user.id,
        action="SENSOR_DEVICE_TOGGLED",
        affected_record=f"device:{device.device_uid}",
        description=f"{user.email} set sensor {device.device_uid} is_active={device.is_active}.",
    )
    db.commit()
    db.refresh(device)
    return SensorDeviceOut(
        id=device.id,
        device_uid=device.device_uid,
        name=device.name,
        organization_id=device.organization_id,
        location_id=device.location_id,
        location_name=loc.location_name if loc else "",
        api_key_prefix=device.api_key_prefix,
        protocol=device.protocol,
        last_seen_at=device.last_seen_at,
        is_active=device.is_active,
        created_at=device.created_at,
    )


# --- Live Telemetry Ingestion (Device Key Auth) ---

@router.post("/telemetry/ingest", status_code=status.HTTP_201_CREATED)
def ingest_telemetry(
    payload: TelemetryIngestPayload,
    x_device_key: Optional[str] = Header(None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
):
    if not x_device_key or not x_device_key.strip():
        raise HTTPException(status_code=401, detail="Missing X-Device-Key header.")

    key_hash = _hash_device_key(x_device_key.strip())
    device = db.query(SensorDevice).filter(SensorDevice.api_key_hash == key_hash).first()
    if not device or not device.is_active:
        raise HTTPException(status_code=401, detail="Invalid or inactive sensor device key.")

    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == device.location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Assigned monitoring location not found.")

    try:
        validate_observation_measurements(
            payload.ph,
            payload.temperature,
            payload.salinity,
            payload.dissolved_oxygen,
            payload.sampling_depth_m,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    obs_time = payload.observation_date or datetime.now(timezone.utc)
    obs = EnvironmentalObservation(
        observation_code=generate_observation_code(),
        location_id=loc.id,
        latitude=loc.latitude,
        longitude=loc.longitude,
        observation_date=obs_time,
        ph=payload.ph,
        temperature=payload.temperature,
        salinity=payload.salinity,
        dissolved_oxygen=payload.dissolved_oxygen,
        measurement_method=f"Automated telemetry ({device.protocol})",
        instrument=device.name,
        sensor_id=device.device_uid,
        ph_scale=payload.ph_scale,
        do_method=payload.do_method,
        measurement_uncertainty=payload.measurement_uncertainty,
        sampling_depth_m=payload.sampling_depth_m,
        collection_conditions=payload.collection_conditions,
        qc_status="pending_qc",
        data_source=f"Sensor Telemetry · {device.device_uid}",
        provenance_type="instrument_generated",
        researcher_id=None,
        verification_status="unreviewed",
        organization_id=loc.organization_id or device.organization_id,
        visibility=loc.visibility or "public",
        notes=payload.notes,
    )
    flags = compute_structured_anomaly_flags(obs)
    obs.qc_status = "flagged" if flags else "passed"

    db.add(obs)
    db.flush()

    device.last_seen_at = datetime.now(timezone.utc)
    alerts_created = create_alerts_for_observation(db, obs)

    log_observation_audit(
        db,
        observation_id=obs.id,
        user_id=None,
        action="TELEMETRY_INGESTED",
        previous_values=None,
        new_values=obs_snapshot(obs),
    )
    db.commit()
    db.refresh(obs)

    return {
        "observation_id": obs.id,
        "observation_code": obs.observation_code,
        "device_uid": device.device_uid,
        "location_name": loc.location_name,
        "visibility": obs.visibility,
        "qc_status": obs.qc_status,
        "alerts_triggered": alerts_created,
    }


# --- Threshold Alert Events ---

@router.get("/alerts", response_model=List[AlertEventOut])
def list_alerts(
    status_filter: Optional[str] = Query(None, alias="status"),
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(AlertEvent).order_by(AlertEvent.created_at.desc())
    if user.role != "admin":
        if user.organization_id is not None:
            q = q.filter((AlertEvent.organization_id == user.organization_id) | (AlertEvent.organization_id.is_(None)))
        else:
            q = q.filter(AlertEvent.organization_id.is_(None))
    if status_filter:
        q = q.filter(AlertEvent.status == status_filter)
    rows = q.limit(100).all()
    loc_names = {l.id: l.location_name for l in db.query(MonitoringLocation).all()}
    return [
        AlertEventOut(
            id=a.id,
            organization_id=a.organization_id,
            location_id=a.location_id,
            location_name=loc_names.get(a.location_id, ""),
            observation_id=a.observation_id,
            severity=a.severity,
            parameter=a.parameter,
            recorded_value=a.recorded_value,
            threshold_rule=a.threshold_rule,
            channel=a.channel,
            status=a.status,
            acknowledged_at=a.acknowledged_at,
            created_at=a.created_at,
        )
        for a in rows
    ]


@router.patch("/alerts/{alert_id}", response_model=AlertEventOut)
def update_alert_status(
    alert_id: int,
    new_status: str = Query(..., regex="^(acknowledged|resolved)$"),
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    alert = db.query(AlertEvent).filter(AlertEvent.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    if user.role != "admin" and alert.organization_id is not None and alert.organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="Not authorized for this organization's alerts.")

    alert.status = new_status
    alert.acknowledged_by_id = user.id
    alert.acknowledged_at = datetime.now(timezone.utc)
    log_system_audit(
        db,
        user_id=user.id,
        action="ALERT_STATUS_UPDATED",
        affected_record=f"alert:{alert.id}",
        description=f"{user.email} marked alert #{alert.id} ({alert.parameter}) as {new_status}.",
    )
    db.commit()
    db.refresh(alert)
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == alert.location_id).first()
    return AlertEventOut(
        id=alert.id,
        organization_id=alert.organization_id,
        location_id=alert.location_id,
        location_name=loc.location_name if loc else "",
        observation_id=alert.observation_id,
        severity=alert.severity,
        parameter=alert.parameter,
        recorded_value=alert.recorded_value,
        threshold_rule=alert.threshold_rule,
        channel=alert.channel,
        status=alert.status,
        acknowledged_at=alert.acknowledged_at,
        created_at=alert.created_at,
    )
