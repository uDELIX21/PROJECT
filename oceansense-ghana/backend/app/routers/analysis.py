import csv
import io
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.advisory_store import load_advisory
from app.database import get_db
from app.models import (
    EnvironmentalObservation,
    IncidentReport,
    MonitoringLocation,
    User,
)
from app.schemas import IncidentPublicOut, ObservationOut
from app.security import get_optional_user, require_researcher_or_admin
from app.utils import compute_rule_based_anomaly_flags, compute_structured_anomaly_flags, sanitize_csv_cell

router = APIRouter(prefix="/api", tags=["Dashboard, Analysis & Exports"])


def _obs_to_dict(obs: EnvironmentalObservation, include_staff_details: bool = True) -> Dict[str, Any]:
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
        notes=obs.notes if include_staff_details else None,
        anomaly_flags=compute_rule_based_anomaly_flags(obs),
        created_at=obs.created_at,
        updated_at=obs.updated_at,
    ).dict()


@router.get("/public/summary")
def get_public_summary(
    include_simulated: bool = False,
    db: Session = Depends(get_db),
):
    total_approved_obs = (
        db.query(EnvironmentalObservation)
        .filter(
            EnvironmentalObservation.verification_status == "validated",
            EnvironmentalObservation.visibility == "public",
        )
        .count()
    )
    simulated_approved_obs = (
        db.query(EnvironmentalObservation)
        .filter(
            EnvironmentalObservation.verification_status == "validated",
            EnvironmentalObservation.provenance_type == "simulated_demo",
        )
        .count()
    )
    real_approved_obs = max(0, total_approved_obs - simulated_approved_obs)

    total_locations = db.query(MonitoringLocation).count()
    demo_locations = (
        db.query(MonitoringLocation)
        .filter(MonitoringLocation.is_demonstration == True)  # noqa: E712
        .count()
    )
    total_incidents = (
        db.query(IncidentReport)
        .filter(IncidentReport.status != "rejected")
        .count()
    )
    verified_incidents = (
        db.query(IncidentReport)
        .filter(IncidentReport.status.in_(["verified", "resolved"]))
        .count()
    )

    obs_base_q = (
        db.query(EnvironmentalObservation)
        .options(
            joinedload(EnvironmentalObservation.location),
            joinedload(EnvironmentalObservation.researcher),
        )
        .filter(
            EnvironmentalObservation.verification_status == "validated",
            EnvironmentalObservation.visibility == "public",
        )
    )
    if not include_simulated:
        obs_base_q = obs_base_q.filter(EnvironmentalObservation.provenance_type != "simulated_demo")

    recent_obs = (
        obs_base_q
        .order_by(EnvironmentalObservation.observation_date.desc())
        .limit(8)
        .all()
    )

    recent_incidents = (
        db.query(IncidentReport)
        .options(joinedload(IncidentReport.attachments))
        .filter(IncidentReport.status != "rejected")
        .order_by(IncidentReport.created_at.desc())
        .limit(6)
        .all()
    )

    trend_q = (
        db.query(EnvironmentalObservation)
        .options(joinedload(EnvironmentalObservation.location))
        .filter(
            EnvironmentalObservation.verification_status == "validated",
            EnvironmentalObservation.visibility == "public",
        )
    )
    if not include_simulated:
        trend_q = trend_q.filter(EnvironmentalObservation.provenance_type != "simulated_demo")

    trend_rows = list(
        reversed(
            trend_q
            .order_by(EnvironmentalObservation.observation_date.desc())
            .limit(100)
            .all()
        )
    )
    trends = [
        {
            "date": r.observation_date.strftime("%Y-%m-%d"),
            "observation_date": r.observation_date.isoformat(),
            "observation_code": r.observation_code,
            "location_name": r.location.location_name if r.location else "",
            "ph": r.ph,
            "temperature": r.temperature,
            "salinity": r.salinity,
            "dissolved_oxygen": r.dissolved_oxygen,
            "measurement_method": r.measurement_method,
            "instrument": r.instrument,
            "data_source": r.data_source,
            "provenance_type": r.provenance_type,
            "verification_status": r.verification_status,
            "is_simulated": r.provenance_type == "simulated_demo",
        }
        for r in trend_rows
    ]

    latest_observation_at = (
        recent_obs[0].observation_date.isoformat() if recent_obs else None
    )

    return {
        "counts": {
            "approved_observations": total_approved_obs,
            "real_approved_observations": real_approved_obs,
            "simulated_approved_observations": simulated_approved_obs,
            "monitoring_locations": total_locations,
            "demonstration_locations": demo_locations,
            "reported_incidents": total_incidents,
            "verified_incidents": verified_incidents,
        },
        "include_simulated": include_simulated,
        "latest_observation_at": latest_observation_at,
        "recent_observations": [_obs_to_dict(o, include_staff_details=False) for o in recent_obs],
        "recent_incidents": [IncidentPublicOut.from_orm(i).dict() for i in recent_incidents],
        "water_quality_trends": trends,
        "has_sufficient_trend_data": len(trends) >= 3,
        "active_advisory": load_advisory(),
    }


@router.get("/analysis")
def get_analysis(
    location_id: Optional[int] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    verification_status: Optional[str] = None,
    provenance_type: Optional[str] = None,
    parameter: Optional[str] = Query(None, regex="^(ph|temperature|salinity|dissolved_oxygen)$"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    is_staff = current_user is not None and current_user.role in ("researcher", "admin")

    q = db.query(EnvironmentalObservation).options(joinedload(EnvironmentalObservation.location))
    if not is_staff:
        q = q.filter(EnvironmentalObservation.verification_status == "validated")
    elif verification_status:
        q = q.filter(EnvironmentalObservation.verification_status == verification_status)

    if location_id is not None:
        q = q.filter(EnvironmentalObservation.location_id == location_id)
    if date_from is not None:
        q = q.filter(EnvironmentalObservation.observation_date >= date_from)
    if date_to is not None:
        q = q.filter(EnvironmentalObservation.observation_date <= date_to)
    if provenance_type:
        q = q.filter(EnvironmentalObservation.provenance_type == provenance_type)

    rows = q.order_by(EnvironmentalObservation.observation_date.asc()).all()

    time_series = []
    flagged_observations = []
    loc_buckets: Dict[str, List[EnvironmentalObservation]] = defaultdict(list)
    month_buckets: Dict[str, List[EnvironmentalObservation]] = defaultdict(list)

    for r in rows:
        loc_name = r.location.location_name if r.location else f"Location {r.location_id}"
        loc_buckets[loc_name].append(r)
        month_key = r.observation_date.strftime("%Y-%m")
        month_buckets[month_key].append(r)

        structured_flags = compute_structured_anomaly_flags(r)
        flags = [f["message"] for f in structured_flags]
        if flags:
            flagged_observations.append(
                {
                    "id": r.id,
                    "observation_code": r.observation_code,
                    "location_name": loc_name,
                    "observation_date": r.observation_date.isoformat(),
                    "verification_status": r.verification_status,
                    "provenance_type": r.provenance_type,
                    "flags": flags,
                    "structured_flags": structured_flags,
                    "disclaimer": "Rule-based screening flag — requires manual review. Not a confirmed pollution event or proof of ocean acidification.",
                }
            )

        time_series.append(
            {
                "date": r.observation_date.strftime("%Y-%m-%d"),
                "observation_code": r.observation_code,
                "location_id": r.location_id,
                "location_name": loc_name,
                "ph": r.ph,
                "temperature": r.temperature,
                "salinity": r.salinity,
                "dissolved_oxygen": r.dissolved_oxygen,
                "provenance_type": r.provenance_type,
                "verification_status": r.verification_status,
            }
        )

    def _avg(vals: List[Optional[float]]) -> Optional[float]:
        clean = [v for v in vals if v is not None]
        return round(sum(clean) / len(clean), 3) if clean else None

    location_comparison = [
        {
            "location_name": name,
            "count": len(items),
            "avg_ph": _avg([i.ph for i in items]),
            "avg_temperature": _avg([i.temperature for i in items]),
            "avg_salinity": _avg([i.salinity for i in items]),
            "avg_dissolved_oxygen": _avg([i.dissolved_oxygen for i in items]),
        }
        for name, items in sorted(loc_buckets.items())
    ]

    monthly_summary = [
        {
            "month": month,
            "count": len(items),
            "avg_ph": _avg([i.ph for i in items]),
            "avg_temperature": _avg([i.temperature for i in items]),
            "avg_salinity": _avg([i.salinity for i in items]),
            "avg_dissolved_oxygen": _avg([i.dissolved_oxygen for i in items]),
        }
        for month, items in sorted(month_buckets.items())
    ]

    inc_rows = db.query(IncidentReport).filter(IncidentReport.status != "rejected").all()
    cat_counts: Dict[str, int] = defaultdict(int)
    status_counts: Dict[str, int] = defaultdict(int)
    for inc in inc_rows:
        cat_counts[inc.category] += 1
        status_counts[inc.status] += 1

    limitations: List[str] = []
    if len(rows) == 0:
        limitations.append("No observations match the selected filters.")
    elif len(rows) < 3:
        limitations.append(
            f"Only {len(rows)} observation(s) match the current filter. A single pH measurement or small sample cannot establish a long-term ocean acidification trend."
        )
    if any(r.provenance_type == "simulated_demo" for r in rows):
        limitations.append(
            "Dataset includes SIMULATED demonstration records. Simulated records must not be interpreted as real Ghanaian coastal measurements."
        )

    ph_vals = [r.ph for r in rows if r.ph is not None]
    sal_vals = [r.salinity for r in rows if r.salinity is not None]
    sim_count = sum(1 for r in rows if r.provenance_type == "simulated_demo")
    real_count = len(rows) - sim_count

    def _stats(vals: List[float]):
        if not vals:
            return {"count": 0, "mean": None, "min": None, "max": None}
        return {
            "count": len(vals),
            "mean": round(sum(vals) / len(vals), 3),
            "min": round(min(vals), 3),
            "max": round(max(vals), 3),
        }

    ph_stats = _stats(ph_vals)
    sal_stats = _stats(sal_vals)

    if ph_stats["mean"] is None:
        ph_assessment = "No pH measurements available under current filters."
    elif ph_stats["mean"] < 7.8:
        ph_assessment = f"Mean pH ({ph_stats['mean']:.2f}) is below the 7.80 coastal seawater screening threshold and warrants scientific review."
    elif ph_stats["mean"] <= 8.4:
        ph_assessment = f"Mean pH ({ph_stats['mean']:.2f}) falls within typical marine/coastal alkaline seawater range (7.80–8.40)."
    else:
        ph_assessment = f"Mean pH ({ph_stats['mean']:.2f}) is above 8.40 and warrants instrument/calibration review."

    if sal_stats["mean"] is None:
        sal_assessment = "No salinity measurements available under current filters."
    elif sal_stats["mean"] < 0.5:
        sal_assessment = f"Mean salinity ({sal_stats['mean']:.2f} PSU) reflects freshwater conditions (< 0.5 PSU)."
    elif sal_stats["mean"] < 30.0:
        sal_assessment = f"Mean salinity ({sal_stats['mean']:.2f} PSU) reflects brackish / estuarine mixing (0.5–30.0 PSU)."
    elif sal_stats["mean"] <= 38.0:
        sal_assessment = f"Mean salinity ({sal_stats['mean']:.2f} PSU) reflects typical coastal/marine seawater (30.0–38.0 PSU)."
    else:
        sal_assessment = f"Mean salinity ({sal_stats['mean']:.2f} PSU) is hypersaline (> 38.0 PSU)."

    water_body_report = {
        "ph": {**ph_stats, "assessment": ph_assessment},
        "salinity": {**sal_stats, "assessment": sal_assessment},
        "provenance_breakdown": {
            "real_or_external_records": real_count,
            "simulated_demo_records": sim_count,
        },
    }


    dq_q = db.query(EnvironmentalObservation)
    if location_id is not None:
        dq_q = dq_q.filter(EnvironmentalObservation.location_id == location_id)
    dq_rows = dq_q.all()
    dq_latest = max((r.observation_date for r in dq_rows), default=None)
    data_quality_summary = {
        "total_observations": len(dq_rows),
        "validated": sum(1 for r in dq_rows if r.verification_status == "validated"),
        "unreviewed": sum(1 for r in dq_rows if r.verification_status == "unreviewed"),
        "under_review": sum(1 for r in dq_rows if r.verification_status == "under_review"),
        "rejected": sum(1 for r in dq_rows if r.verification_status == "rejected"),
        "simulated": sum(1 for r in dq_rows if r.provenance_type == "simulated_demo"),
        "missing_parameter_count": sum(
            1
            for r in dq_rows
            if r.ph is None or r.temperature is None or r.salinity is None or r.dissolved_oxygen is None
        ),
        "latest_observation_at": dq_latest.isoformat() if dq_latest else None,
        "qc_breakdown": {
            "passed": sum(1 for r in dq_rows if r.qc_status == "passed"),
            "pending_qc": sum(1 for r in dq_rows if (r.qc_status or "pending_qc") == "pending_qc"),
            "flagged": sum(1 for r in dq_rows if r.qc_status == "flagged"),
            "failed": sum(1 for r in dq_rows if r.qc_status == "failed"),
        },
    }

    return {
        "total_observations": len(rows),
        "data_quality_summary": data_quality_summary,
        "water_body_report": water_body_report,
        "selected_parameter": parameter,
        "time_series": time_series,
        "location_comparison": location_comparison,
        "monthly_summary": monthly_summary,
        "incident_distribution": {
            "by_category": [{"category": k, "count": v} for k, v in sorted(cat_counts.items())],
            "by_status": [{"status": k, "count": v} for k, v in sorted(status_counts.items())],
        },
        "anomaly_flags": flagged_observations,
        "limitations": limitations,
    }


@router.get("/reports/summary")
def generate_report_summary(
    location_id: Optional[int] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    verification_status: Optional[str] = None,
    include_simulated: bool = False,
    _user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(EnvironmentalObservation).options(
        joinedload(EnvironmentalObservation.location),
        joinedload(EnvironmentalObservation.researcher),
    )
    # Never silently include rejected records unless explicitly requested
    if verification_status:
        q = q.filter(EnvironmentalObservation.verification_status == verification_status)
    else:
        q = q.filter(EnvironmentalObservation.verification_status != "rejected")

    if not include_simulated:
        q = q.filter(EnvironmentalObservation.provenance_type != "simulated_demo")
    if location_id is not None:
        q = q.filter(EnvironmentalObservation.location_id == location_id)
    if date_from is not None:
        q = q.filter(EnvironmentalObservation.observation_date >= date_from)
    if date_to is not None:
        q = q.filter(EnvironmentalObservation.observation_date <= date_to)

    obs_rows = q.order_by(EnvironmentalObservation.observation_date.desc()).all()

    inc_q = db.query(IncidentReport)
    if not include_simulated:
        inc_q = inc_q.filter(IncidentReport.is_demonstration == False)  # noqa: E712
    if date_from is not None:
        inc_q = inc_q.filter(IncidentReport.incident_date >= date_from)
    if date_to is not None:
        inc_q = inc_q.filter(IncidentReport.incident_date <= date_to)
    inc_rows = inc_q.order_by(IncidentReport.incident_date.desc()).all()

    return {
        "generated_at": datetime.utcnow().isoformat() + "Z",
        "filters": {
            "location_id": location_id,
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
            "verification_status": verification_status or "all_non_rejected",
            "include_simulated": include_simulated,
        },
        "observation_count": len(obs_rows),
        "observations": [_obs_to_dict(o) for o in obs_rows],
        "incident_count": len(inc_rows),
        "incidents": [IncidentPublicOut.from_orm(i).dict() for i in inc_rows],
        "scientific_notice": (
            "Includes SIMULATED demonstration records — not real measurements."
            if include_simulated
            else "Verified/non-rejected scientific records only (simulated and rejected records excluded)."
        ),
    }


@router.get("/exports/observations.csv")
def export_observations_csv(
    location_id: Optional[int] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    verification_status: Optional[str] = None,
    include_simulated: bool = False,
    _user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(EnvironmentalObservation).options(
        joinedload(EnvironmentalObservation.location),
        joinedload(EnvironmentalObservation.researcher),
    )
    if verification_status:
        q = q.filter(EnvironmentalObservation.verification_status == verification_status)
    else:
        q = q.filter(EnvironmentalObservation.verification_status != "rejected")
    if not include_simulated:
        q = q.filter(EnvironmentalObservation.provenance_type != "simulated_demo")
    if location_id is not None:
        q = q.filter(EnvironmentalObservation.location_id == location_id)
    if date_from is not None:
        q = q.filter(EnvironmentalObservation.observation_date >= date_from)
    if date_to is not None:
        q = q.filter(EnvironmentalObservation.observation_date <= date_to)

    rows = q.order_by(EnvironmentalObservation.observation_date.desc()).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Observation Code",
        "Location Name",
        "Region",
        "Latitude",
        "Longitude",
        "Observation Date (UTC)",
        "Water pH",
        "Temperature (C)",
        "Salinity (PSU)",
        "Dissolved Oxygen (mg/L)",
        "Measurement Method",
        "Instrument",
        "Calibration Date (UTC)",
        "Sampling Depth (m)",
        "Collection Conditions",
        "QC Status",
        "pH Scale",
        "Sensor ID",
        "DO Method",
        "Uncertainty",
        "Data Source",
        "Provenance Type",
        "Verification Status",
        "Researcher",
        "Notes",
    ])
    for r in rows:
        writer.writerow([
            sanitize_csv_cell(c) for c in [
                r.observation_code,
                r.location.location_name if r.location else "",
                r.location.region if r.location else "",
                r.latitude if r.latitude is not None else "",
                r.longitude if r.longitude is not None else "",
                r.observation_date.isoformat(),
                r.ph if r.ph is not None else "",
                r.temperature if r.temperature is not None else "",
                r.salinity if r.salinity is not None else "",
                r.dissolved_oxygen if r.dissolved_oxygen is not None else "",
                r.measurement_method,
                r.instrument,
                r.calibration_date.isoformat() if r.calibration_date else "",
                r.sampling_depth_m if r.sampling_depth_m is not None else "",
                r.collection_conditions or "",
                r.qc_status or "pending_qc",
                r.ph_scale or "",
                r.sensor_id or "",
                r.do_method or "",
                r.measurement_uncertainty or "",
                r.data_source,
                r.provenance_type,
                r.verification_status,
                r.researcher.full_name if r.researcher else "",
                r.notes or "",
            ]
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=oceansense_observations.csv"},
    )


@router.get("/exports/incidents.csv")
def export_incidents_csv(
    status_filter: Optional[str] = None,
    include_simulated: bool = False,
    _user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(IncidentReport)
    if status_filter:
        q = q.filter(IncidentReport.status == status_filter)
    if not include_simulated:
        q = q.filter(IncidentReport.is_demonstration == False)  # noqa: E712

    rows = q.order_by(IncidentReport.created_at.desc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Reference Number",
        "Title",
        "Category",
        "Location Description",
        "Latitude",
        "Longitude",
        "Incident Date (UTC)",
        "Status",
        "Linked Primary Ref",
        "Is Demonstration",
        "Description",
        "Created At (UTC)",
    ])
    for r in rows:
        writer.writerow([
            sanitize_csv_cell(c) for c in [
                r.reference_number,
                r.title,
                r.category,
                r.location_description,
                r.latitude if r.latitude is not None else "",
                r.longitude if r.longitude is not None else "",
                r.incident_date.isoformat(),
                r.status,
                r.linked_parent_ref or "",
                "SIMULATED" if r.is_demonstration else "REAL",
                r.description,
                r.created_at.isoformat(),
            ]
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=oceansense_incidents.csv"},
    )
