from datetime import datetime
from typing import List, Optional
import csv
import io
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    EnvironmentalObservation,
    MonitoringLocation,
    ObservationAuditLog,
    User,
)
from app.schemas import (
    ObservationAuditOut,
    ObservationCreate,
    ObservationOut,
    ObservationStatusUpdate,
    ObservationUpdate,
)
from app.security import get_optional_user, require_admin, require_researcher_or_admin
from app.utils import (
    compute_rule_based_anomaly_flags,
    generate_observation_code,
    log_observation_audit,
    log_system_audit,
    obs_snapshot,
)

router = APIRouter(prefix="/api/observations", tags=["Environmental Observations"])


def _to_out(obs: EnvironmentalObservation, include_staff_details: bool = True) -> ObservationOut:
    return ObservationOut(
        id=obs.id,
        observation_code=obs.observation_code,
        location_id=obs.location_id,
        location_name=obs.location.location_name if obs.location else "",
        region=obs.location.region if obs.location else "",
        location_is_demonstration=bool(obs.location.is_demonstration) if obs.location else False,
        latitude=obs.latitude,
        longitude=obs.longitude,
        observation_date=obs.observation_date,
        ph=obs.ph,
        temperature=obs.temperature,
        salinity=obs.salinity,
        dissolved_oxygen=obs.dissolved_oxygen,
        measurement_method=obs.measurement_method,
        instrument=obs.instrument,
        calibration_date=obs.calibration_date,
        sampling_depth_m=obs.sampling_depth_m,
        collection_conditions=obs.collection_conditions,
        qc_status=obs.qc_status or "pending_qc",
        ph_scale=obs.ph_scale,
        sensor_id=obs.sensor_id,
        do_method=obs.do_method,
        measurement_uncertainty=obs.measurement_uncertainty,
        data_source=obs.data_source,
        provenance_type=obs.provenance_type,
        researcher_id=obs.researcher_id,
        researcher_name=(obs.researcher.full_name if obs.researcher else None) if include_staff_details else None,
        verification_status=obs.verification_status,
        organization_id=obs.organization_id,
        visibility=obs.visibility or "public",
        notes=obs.notes if include_staff_details else None,
        anomaly_flags=compute_rule_based_anomaly_flags(obs),
        created_at=obs.created_at,
        updated_at=obs.updated_at,
    )


@router.get("", response_model=List[ObservationOut])
def list_observations(
    location_id: Optional[int] = None,
    verification_status: Optional[str] = None,
    qc_status: Optional[str] = None,
    provenance_type: Optional[str] = None,
    search: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    sort_by: str = Query("observation_date", regex="^(observation_date|ph|temperature|salinity|dissolved_oxygen|created_at)$"),
    sort_order: str = Query("desc", regex="^(asc|desc)$"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    is_staff = current_user is not None and current_user.role in ("researcher", "admin")

    q = db.query(EnvironmentalObservation).options(
        joinedload(EnvironmentalObservation.location),
        joinedload(EnvironmentalObservation.researcher),
    )

    if not is_staff:
        # Public users can ONLY view validated observations
        q = q.filter(EnvironmentalObservation.verification_status == "validated")
    elif verification_status:
        q = q.filter(EnvironmentalObservation.verification_status == verification_status)

    if location_id is not None:
        q = q.filter(EnvironmentalObservation.location_id == location_id)
    if qc_status:
        q = q.filter(EnvironmentalObservation.qc_status == qc_status)
    if provenance_type:
        q = q.filter(EnvironmentalObservation.provenance_type == provenance_type)
    if date_from is not None:
        q = q.filter(EnvironmentalObservation.observation_date >= date_from)
    if date_to is not None:
        q = q.filter(EnvironmentalObservation.observation_date <= date_to)
    if search:
        term = f"%{search.strip()}%"
        q = q.join(MonitoringLocation, isouter=True).filter(
            or_(
                EnvironmentalObservation.observation_code.ilike(term),
                EnvironmentalObservation.data_source.ilike(term),
                EnvironmentalObservation.instrument.ilike(term),
                EnvironmentalObservation.measurement_method.ilike(term),
                EnvironmentalObservation.notes.ilike(term),
                MonitoringLocation.location_name.ilike(term),
            )
        )

    sort_col = getattr(EnvironmentalObservation, sort_by)
    q = q.order_by(desc(sort_col) if sort_order == "desc" else asc(sort_col))
    rows = q.offset(offset).limit(limit).all()
    return [_to_out(r, include_staff_details=is_staff) for r in rows]


@router.get("/{observation_id}", response_model=ObservationOut)
def get_observation(
    observation_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    obs = (
        db.query(EnvironmentalObservation)
        .options(
            joinedload(EnvironmentalObservation.location),
            joinedload(EnvironmentalObservation.researcher),
        )
        .filter(EnvironmentalObservation.id == observation_id)
        .first()
    )
    if not obs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Observation not found.")

    is_staff = current_user is not None and current_user.role in ("researcher", "admin")
    if not is_staff and obs.verification_status != "validated":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unvalidated observations are not publicly accessible.",
        )
    return _to_out(obs, include_staff_details=is_staff)


@router.post("", response_model=ObservationOut, status_code=status.HTTP_201_CREATED)
def create_observation(
    payload: ObservationCreate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == payload.location_id).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Monitoring location not found.")

    # Never auto-validate based on plausible ranges
    obs = EnvironmentalObservation(
        observation_code=generate_observation_code(),
        location_id=loc.id,
        latitude=payload.latitude if payload.latitude is not None else loc.latitude,
        longitude=payload.longitude if payload.longitude is not None else loc.longitude,
        observation_date=payload.observation_date,
        ph=payload.ph,
        temperature=payload.temperature,
        salinity=payload.salinity,
        dissolved_oxygen=payload.dissolved_oxygen,
        measurement_method=payload.measurement_method.strip(),
        instrument=payload.instrument.strip(),
        calibration_date=payload.calibration_date,
        sampling_depth_m=payload.sampling_depth_m,
        collection_conditions=payload.collection_conditions.strip() if payload.collection_conditions else None,
        qc_status=payload.qc_status or "pending_qc",
        ph_scale=payload.ph_scale.strip() if payload.ph_scale else None,
        sensor_id=payload.sensor_id.strip() if payload.sensor_id else None,
        do_method=payload.do_method.strip() if payload.do_method else None,
        measurement_uncertainty=payload.measurement_uncertainty.strip() if payload.measurement_uncertainty else None,
        data_source=payload.data_source.strip(),
        provenance_type=payload.provenance_type,
        researcher_id=user.id,
        verification_status="unreviewed",
        organization_id=loc.organization_id or user.organization_id,
        visibility=loc.visibility or "public",
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(obs)
    db.flush()

    from app.routers.telemetry import create_alerts_for_observation
    create_alerts_for_observation(db, obs)

    log_observation_audit(
        db,
        observation_id=obs.id,
        user_id=user.id,
        action="CREATED",
        previous_values=None,
        new_values=obs_snapshot(obs),
    )
    log_system_audit(
        db,
        user_id=user.id,
        action="OBSERVATION_CREATED",
        affected_record=f"observation:{obs.observation_code}",
        description=f"{user.email} entered observation {obs.observation_code} at {loc.location_name} (status: unreviewed).",
    )
    db.commit()
    db.refresh(obs)
    return _to_out(obs)


@router.patch("/{observation_id}", response_model=ObservationOut)
def update_observation(
    observation_id: int,
    payload: ObservationUpdate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    obs = (
        db.query(EnvironmentalObservation)
        .options(joinedload(EnvironmentalObservation.location))
        .filter(EnvironmentalObservation.id == observation_id)
        .first()
    )
    if not obs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Observation not found.")

    if user.role == "researcher" and obs.verification_status == "validated":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Validated observations can only be modified by an administrator.",
        )

    if payload.provenance_type is not None and payload.provenance_type != obs.provenance_type and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an administrator can change an observation's provenance type.",
        )

    prev = obs_snapshot(obs)

    if payload.location_id is not None:
        loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == payload.location_id).first()
        if not loc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target monitoring location not found.")
        obs.location_id = loc.id

    update_data = payload.dict(exclude_unset=True)
    for field, val in update_data.items():
        if field == "location_id":
            continue
        setattr(obs, field, val.strip() if isinstance(val, str) else val)

    # Ensure at least one measurement remains non-null
    if (
        obs.ph is None
        and obs.temperature is None
        and obs.salinity is None
        and obs.dissolved_oxygen is None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Observation must retain at least one water quality measurement.",
        )

    new_snap = obs_snapshot(obs)
    log_observation_audit(
        db,
        observation_id=obs.id,
        user_id=user.id,
        action="UPDATED",
        previous_values=prev,
        new_values=new_snap,
    )
    log_system_audit(
        db,
        user_id=user.id,
        action="OBSERVATION_UPDATED",
        affected_record=f"observation:{obs.observation_code}",
        description=f"{user.email} updated observation {obs.observation_code}.",
    )
    db.commit()
    db.refresh(obs)
    return _to_out(obs)


@router.patch("/{observation_id}/status", response_model=ObservationOut)
def update_observation_status(
    observation_id: int,
    payload: ObservationStatusUpdate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    obs = (
        db.query(EnvironmentalObservation)
        .options(joinedload(EnvironmentalObservation.location))
        .filter(EnvironmentalObservation.id == observation_id)
        .first()
    )
    if not obs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Observation not found.")

    if obs.verification_status == "validated" and payload.verification_status != "validated":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Validated observations cannot be un-validated via the status route.",
        )

    if payload.verification_status == "validated":
        if user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only an administrator can mark an observation as validated.",
            )
        if obs.researcher_id == user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Two-person validation required: you cannot validate your own observation.",
            )
        if obs.provenance_type == "simulated_demo":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Simulated demonstration records cannot be marked as scientifically validated.",
            )

    prev = obs_snapshot(obs)
    old_status = obs.verification_status
    obs.verification_status = payload.verification_status
    if payload.review_note:
        existing_notes = obs.notes or ""
        stamp = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
        obs.notes = f"{existing_notes}\n[Review {stamp} by {user.full_name}]: {payload.review_note.strip()}".strip()

    new_snap = obs_snapshot(obs)
    log_observation_audit(
        db,
        observation_id=obs.id,
        user_id=user.id,
        action=f"STATUS_{old_status.upper()}_TO_{payload.verification_status.upper()}",
        previous_values=prev,
        new_values=new_snap,
    )
    log_system_audit(
        db,
        user_id=user.id,
        action="OBSERVATION_STATUS_CHANGED",
        affected_record=f"observation:{obs.observation_code}",
        description=f"{user.email} changed {obs.observation_code} status from {old_status} to {payload.verification_status}.",
    )
    db.commit()
    db.refresh(obs)
    return _to_out(obs)


@router.delete("/{observation_id}")
def delete_observation(
    observation_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    obs = db.query(EnvironmentalObservation).filter(EnvironmentalObservation.id == observation_id).first()
    if not obs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Observation not found.")

    import json as _json
    code = obs.observation_code
    snap = obs_snapshot(obs)
    db.delete(obs)
    log_system_audit(
        db,
        user_id=admin.id,
        action="OBSERVATION_DELETED",
        affected_record=f"observation:{code}",
        description=f"Admin {admin.email} deleted observation {code}. Preserved snapshot: {_json.dumps(snap)}",
    )
    db.commit()
    return {"message": f"Observation {code} deleted."}


@router.get("/{observation_id}/audit", response_model=List[ObservationAuditOut])
def get_observation_audit_logs(
    observation_id: int,
    _user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    obs = db.query(EnvironmentalObservation).filter(EnvironmentalObservation.id == observation_id).first()
    if not obs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Observation not found.")

    logs = (
        db.query(ObservationAuditLog)
        .options(joinedload(ObservationAuditLog.user))
        .filter(ObservationAuditLog.observation_id == observation_id)
        .order_by(ObservationAuditLog.created_at.desc())
        .all()
    )
    return [
        ObservationAuditOut(
            id=log.id,
            observation_id=log.observation_id,
            user_id=log.user_id,
            user_name=log.user.full_name if log.user else "System",
            action=log.action,
            previous_values=log.previous_values,
            new_values=log.new_values,
            created_at=log.created_at,
        )
        for log in logs
    ]


@router.post("/import-csv")
async def import_observations_csv(
    location_id: int = Form(...),
    data_source: str = Form(..., min_length=2, max_length=255),
    provenance_type: str = Form("external_dataset"),
    file: UploadFile = File(...),
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    if provenance_type not in ("manually_entered", "external_dataset", "instrument_generated", "simulated_demo"):
        raise HTTPException(status_code=422, detail="Invalid provenance_type.")

    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Monitoring location not found.")

    raw = await file.read()
    if len(raw) > 2 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds the 2 MB upload limit.")
    try:
        decoded = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=422, detail="CSV file must be UTF-8 encoded.")

    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames:
        raise HTTPException(status_code=422, detail="CSV file has no header row.")

    rows_list = list(reader)
    if len(rows_list) > 1000:
        raise HTTPException(status_code=422, detail="CSV import is limited to 1,000 rows per upload.")

    def _opt_float(val: Optional[str]) -> Optional[float]:
        if val is None or val.strip() == "":
            return None
        return float(val.strip())

    imported_count = 0
    errors = []
    for idx, row in enumerate(rows_list, start=2):
        try:
            date_str = (row.get("observation_date") or row.get("date") or "").strip()
            if not date_str:
                raise ValueError("Missing observation_date")
            obs_date = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
            ph = _opt_float(row.get("ph"))
            temp = _opt_float(row.get("temperature"))
            sal = _opt_float(row.get("salinity"))
            do = _opt_float(row.get("dissolved_oxygen"))
            depth_m = _opt_float(row.get("sampling_depth_m"))
            validate_observation_measurements(ph, temp, sal, do, depth_m)

            method = (row.get("measurement_method") or "Imported dataset protocol").strip()
            instrument = (row.get("instrument") or "External / Recorded instrument").strip()
            row_source = (row.get("data_source") or data_source).strip()
            notes = (row.get("notes") or "").strip() or None

            with db.begin_nested():
                obs = EnvironmentalObservation(
                    observation_code=generate_observation_code(),
                    location_id=loc.id,
                    latitude=loc.latitude,
                    longitude=loc.longitude,
                    observation_date=obs_date,
                    ph=ph,
                    temperature=temp,
                    salinity=sal,
                    dissolved_oxygen=do,
                    measurement_method=method,
                    instrument=instrument,
                    sampling_depth_m=depth_m,
                    collection_conditions=(row.get("collection_conditions") or "").strip() or None,
                    qc_status=(row.get("qc_status") or "pending_qc").strip() if (row.get("qc_status") or "pending_qc").strip() in ("pending_qc", "passed", "flagged", "failed") else "pending_qc",
                    ph_scale=(row.get("ph_scale") or "").strip() or None,
                    sensor_id=(row.get("sensor_id") or "").strip() or None,
                    do_method=(row.get("do_method") or "").strip() or None,
                    measurement_uncertainty=(row.get("measurement_uncertainty") or "").strip() or None,
                    data_source=row_source,
                    provenance_type=provenance_type,
                    researcher_id=user.id,
                    verification_status="unreviewed",
                    notes=notes,
                )
                db.add(obs)
                db.flush()
                log_observation_audit(
                    db,
                    observation_id=obs.id,
                    user_id=user.id,
                    action="CSV_IMPORTED",
                    previous_values=None,
                    new_values=obs_snapshot(obs),
                )
            imported_count += 1
        except Exception as exc:
            errors.append(f"Row {idx}: {exc}")

    if imported_count > 0:
        log_system_audit(
            db,
            user_id=user.id,
            action="OBSERVATIONS_CSV_IMPORTED",
            affected_record=f"location:{loc.id}",
            description=f"{user.email} imported {imported_count} observation(s) from {file.filename} ({data_source}).",
        )
        db.commit()
    else:
        db.rollback()

    return {
        "imported_count": imported_count,
        "errors": errors[:20],
        "location_name": loc.location_name,
    }
