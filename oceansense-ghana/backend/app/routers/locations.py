from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import EnvironmentalObservation, MonitoringLocation, User
from app.schemas import LocationCreate, LocationOut, LocationUpdate, ObservationBrief
from app.security import get_optional_user, require_admin, require_researcher_or_admin
from app.utils import log_system_audit

router = APIRouter(prefix="/api/locations", tags=["Monitoring Locations"])


def _serialize_location(loc: MonitoringLocation, db: Session, include_unapproved_count: bool) -> LocationOut:
    q = db.query(EnvironmentalObservation).filter(EnvironmentalObservation.location_id == loc.id)
    if not include_unapproved_count:
        q = q.filter(EnvironmentalObservation.verification_status == "validated")
    count = q.count()

    latest_approved = (
        db.query(EnvironmentalObservation)
        .filter(
            EnvironmentalObservation.location_id == loc.id,
            EnvironmentalObservation.verification_status == "validated",
        )
        .order_by(EnvironmentalObservation.observation_date.desc())
        .first()
    )

    return LocationOut(
        id=loc.id,
        location_name=loc.location_name,
        region=loc.region,
        description=loc.description,
        latitude=loc.latitude,
        longitude=loc.longitude,
        is_demonstration=loc.is_demonstration,
        has_active_sensor=loc.has_active_sensor,
        sampling_frequency=loc.sampling_frequency,
        next_expected_at=loc.next_expected_at,
        organization_id=loc.organization_id,
        visibility=loc.visibility or 'public',
        created_at=loc.created_at,
        observation_count=count,
        latest_approved_observation=ObservationBrief.from_orm(latest_approved) if latest_approved else None,
    )


@router.get("", response_model=List[LocationOut])
def list_locations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_optional_user),
):
    loc_q = db.query(MonitoringLocation)
    if current_user is None or current_user.role == "public":
        loc_q = loc_q.filter(MonitoringLocation.visibility == "public")
    elif current_user.role != "admin":
        if current_user.organization_id is not None:
            loc_q = loc_q.filter(
                (MonitoringLocation.visibility == "public")
                | (MonitoringLocation.organization_id == current_user.organization_id)
            )
        else:
            loc_q = loc_q.filter(MonitoringLocation.visibility == "public")
    locations = loc_q.order_by(MonitoringLocation.location_name.asc()).all()
    if not locations:
        return []
    include_all = current_user is not None and current_user.role in ("researcher", "admin")

    count_q = db.query(
        EnvironmentalObservation.location_id,
        func.count(EnvironmentalObservation.id),
    )
    if not include_all:
        count_q = count_q.filter(EnvironmentalObservation.verification_status == "validated")
    counts_by_loc: Dict[int, int] = dict(count_q.group_by(EnvironmentalObservation.location_id).all())

    latest_subq = (
        db.query(
            EnvironmentalObservation.location_id,
            func.max(EnvironmentalObservation.observation_date).label("max_date"),
        )
        .filter(EnvironmentalObservation.verification_status == "validated")
        .group_by(EnvironmentalObservation.location_id)
        .subquery()
    )
    latest_rows = (
        db.query(EnvironmentalObservation)
        .join(
            latest_subq,
            (EnvironmentalObservation.location_id == latest_subq.c.location_id)
            & (EnvironmentalObservation.observation_date == latest_subq.c.max_date),
        )
        .filter(EnvironmentalObservation.verification_status == "validated")
        .all()
    )
    latest_by_loc: Dict[int, EnvironmentalObservation] = {}
    for row in latest_rows:
        if row.location_id not in latest_by_loc:
            latest_by_loc[row.location_id] = row

    result: List[LocationOut] = []
    for loc in locations:
        latest_approved = latest_by_loc.get(loc.id)
        result.append(
            LocationOut(
                id=loc.id,
                location_name=loc.location_name,
                region=loc.region,
                description=loc.description,
                latitude=loc.latitude,
                longitude=loc.longitude,
                is_demonstration=loc.is_demonstration,
                has_active_sensor=loc.has_active_sensor,
                sampling_frequency=loc.sampling_frequency,
                next_expected_at=loc.next_expected_at,
                organization_id=loc.organization_id,
                visibility=loc.visibility or 'public',
                created_at=loc.created_at,
                observation_count=counts_by_loc.get(loc.id, 0),
                latest_approved_observation=ObservationBrief.from_orm(latest_approved) if latest_approved else None,
            )
        )
    return result


@router.get("/{location_id}", response_model=LocationOut)
def get_location(
    location_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_optional_user),
):
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == location_id).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Monitoring location not found.")
    include_all = current_user is not None and current_user.role in ("researcher", "admin")
    return _serialize_location(loc, db, include_all)


@router.post("", response_model=LocationOut, status_code=status.HTTP_201_CREATED)
def create_location(
    payload: LocationCreate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(MonitoringLocation)
        .filter(MonitoringLocation.location_name == payload.location_name.strip())
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A monitoring location with this name already exists.",
        )

    loc = MonitoringLocation(
        location_name=payload.location_name.strip(),
        region=payload.region.strip(),
        description=payload.description.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        is_demonstration=payload.is_demonstration,
        has_active_sensor=payload.has_active_sensor,
        sampling_frequency=payload.sampling_frequency.strip() if payload.sampling_frequency else None,
        next_expected_at=payload.next_expected_at,
        organization_id=payload.organization_id if user.role == "admin" else user.organization_id,
        visibility=payload.visibility if payload.visibility in ("public", "private") else "public",
    )
    db.add(loc)
    db.flush()
    log_system_audit(
        db,
        user_id=user.id,
        action="LOCATION_CREATED",
        affected_record=f"location:{loc.id}",
        description=f"{user.email} registered monitoring location '{loc.location_name}' ({loc.region}).",
    )
    db.commit()
    db.refresh(loc)
    return _serialize_location(loc, db, True)


@router.patch("/{location_id}", response_model=LocationOut)
def update_location(
    location_id: int,
    payload: LocationUpdate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == location_id).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Monitoring location not found.")

    if payload.is_demonstration is not None and payload.is_demonstration != bool(loc.is_demonstration) and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an administrator can change a station's demonstration classification.",
        )

    changes = []
    for field in ("location_name", "region", "description", "latitude", "longitude", "is_demonstration", "has_active_sensor", "sampling_frequency", "next_expected_at", "organization_id", "visibility"):
        val = getattr(payload, field)
        if val is not None:
            clean_val = val.strip() if isinstance(val, str) else val
            old_val = getattr(loc, field)
            if old_val != clean_val:
                changes.append(f"{field}: {old_val!r} -> {clean_val!r}")
                setattr(loc, field, clean_val)

    diff_summary = f" Changes: {'; '.join(changes)}." if changes else ""
    log_system_audit(
        db,
        user_id=user.id,
        action="LOCATION_UPDATED",
        affected_record=f"location:{loc.id}",
        description=f"{user.email} updated monitoring location '{loc.location_name}'.{diff_summary}",
    )
    db.commit()
    db.refresh(loc)
    return _serialize_location(loc, db, True)


@router.delete("/{location_id}")
def delete_location(
    location_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    loc = db.query(MonitoringLocation).filter(MonitoringLocation.id == location_id).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Monitoring location not found.")

    obs_count = db.query(EnvironmentalObservation).filter(EnvironmentalObservation.location_id == location_id).count()
    if obs_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete location with {obs_count} associated observations.",
        )

    name = loc.location_name
    db.delete(loc)
    log_system_audit(
        db,
        user_id=admin.id,
        action="LOCATION_DELETED",
        affected_record=f"location:{location_id}",
        description=f"Admin {admin.email} deleted monitoring location '{name}'.",
    )
    db.commit()
    return {"message": f"Location '{name}' deleted."}
