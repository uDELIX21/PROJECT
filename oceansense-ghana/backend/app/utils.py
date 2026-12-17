import json
import secrets
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models import EnvironmentalObservation, ObservationAuditLog, SystemAuditLog


def generate_observation_code() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    rand_part = secrets.token_hex(4).upper()
    return f"OBS-{date_part}-{rand_part}"


def generate_reference_number() -> str:
    year = datetime.now(timezone.utc).strftime("%Y")
    rand_part = secrets.token_hex(3).upper()
    return f"OSG-{year}-{rand_part}"


def sanitize_csv_cell(val: Any) -> Any:
    """Prevent spreadsheet formula injection for cells starting with =, +, -, @, tab, or CR."""
    if isinstance(val, str) and val and val[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{val}"
    return val


def compute_structured_anomaly_flags(obs: EnvironmentalObservation) -> List[Dict[str, Any]]:
    """Return structured, explainable rule-based screening flags.

    These are automated screening checks only — never a scientifically confirmed
    pollution event or proof of long-term ocean acidification.
    """
    flags: List[Dict[str, Any]] = []
    if obs.ph is not None:
        if obs.ph < 7.8:
            flags.append(
                {
                    "parameter": "Seawater pH",
                    "recorded_value": f"{obs.ph:.2f} pH units",
                    "rule": "Coastal seawater screening range: 7.80–8.40 pH",
                    "reason": f"Recorded pH ({obs.ph:.2f}) falls below the 7.80 lower screening threshold.",
                    "requires_manual_review": True,
                    "message": f"Rule-based screening flag: pH {obs.ph:.2f} is below typical coastal seawater screening threshold (7.80).",
                }
            )
        elif obs.ph > 8.4:
            flags.append(
                {
                    "parameter": "Seawater pH",
                    "recorded_value": f"{obs.ph:.2f} pH units",
                    "rule": "Coastal seawater screening range: 7.80–8.40 pH",
                    "reason": f"Recorded pH ({obs.ph:.2f}) exceeds the 8.40 upper screening threshold.",
                    "requires_manual_review": True,
                    "message": f"Rule-based screening flag: pH {obs.ph:.2f} is above typical coastal seawater screening threshold (8.40).",
                }
            )
    if obs.temperature is not None:
        if obs.temperature < 18.0 or obs.temperature > 32.0:
            flags.append(
                {
                    "parameter": "Sea Surface Temperature",
                    "recorded_value": f"{obs.temperature:.1f} °C",
                    "rule": "Tropical coastal thermal screening range: 18.0–32.0 °C",
                    "reason": f"Recorded temperature ({obs.temperature:.1f} °C) falls outside the 18.0–32.0 °C screening range.",
                    "requires_manual_review": True,
                    "message": f"Rule-based screening flag: Temperature {obs.temperature:.1f}°C is outside 18.0–32.0°C screening range.",
                }
            )
    if obs.salinity is not None:
        if obs.salinity < 30.0 or obs.salinity > 38.0:
            flags.append(
                {
                    "parameter": "Salinity",
                    "recorded_value": f"{obs.salinity:.1f} PSU",
                    "rule": "Marine coastal salinity screening range: 30.0–38.0 PSU",
                    "reason": f"Recorded salinity ({obs.salinity:.1f} PSU) falls outside the 30.0–38.0 PSU marine screening range (may reflect estuarine mixing or sensor drift).",
                    "requires_manual_review": True,
                    "message": f"Rule-based screening flag: Salinity {obs.salinity:.1f} PSU is outside 30.0–38.0 PSU marine screening range.",
                }
            )
    if obs.dissolved_oxygen is not None:
        if obs.dissolved_oxygen < 4.0:
            flags.append(
                {
                    "parameter": "Dissolved Oxygen",
                    "recorded_value": f"{obs.dissolved_oxygen:.2f} mg/L",
                    "rule": "Coastal low-oxygen stress screening threshold: >= 4.00 mg/L (conventional hypoxia < 2.00 mg/L)",
                    "reason": f"Recorded dissolved oxygen ({obs.dissolved_oxygen:.2f} mg/L) is below the 4.00 mg/L low-oxygen stress screening threshold.",
                    "requires_manual_review": True,
                    "message": f"Rule-based screening flag: Dissolved oxygen {obs.dissolved_oxygen:.2f} mg/L is below 4.00 mg/L low-oxygen stress screening threshold.",
                }
            )
    return flags


def compute_rule_based_anomaly_flags(obs: EnvironmentalObservation) -> List[str]:
    """Rule-based screening flags only — never a scientifically confirmed anomaly."""
    return [f["message"] for f in compute_structured_anomaly_flags(obs)]


def obs_snapshot(obs: EnvironmentalObservation) -> Dict:
    return {
        "location_id": obs.location_id,
        "latitude": obs.latitude,
        "longitude": obs.longitude,
        "observation_date": obs.observation_date.isoformat() if obs.observation_date else None,
        "ph": obs.ph,
        "temperature": obs.temperature,
        "salinity": obs.salinity,
        "dissolved_oxygen": obs.dissolved_oxygen,
        "measurement_method": obs.measurement_method,
        "instrument": obs.instrument,
        "calibration_date": obs.calibration_date.isoformat() if obs.calibration_date else None,
        "sampling_depth_m": obs.sampling_depth_m,
        "collection_conditions": obs.collection_conditions,
        "qc_status": obs.qc_status,
        "ph_scale": obs.ph_scale,
        "sensor_id": obs.sensor_id,
        "do_method": obs.do_method,
        "measurement_uncertainty": obs.measurement_uncertainty,
        "data_source": obs.data_source,
        "provenance_type": obs.provenance_type,
        "verification_status": obs.verification_status,
        "notes": obs.notes,
    }


def log_observation_audit(
    db: Session,
    observation_id: int,
    user_id: Optional[int],
    action: str,
    previous_values: Optional[Dict],
    new_values: Optional[Dict],
) -> None:
    entry = ObservationAuditLog(
        observation_id=observation_id,
        user_id=user_id,
        action=action,
        previous_values=json.dumps(previous_values) if previous_values is not None else None,
        new_values=json.dumps(new_values) if new_values is not None else None,
    )
    db.add(entry)


def log_system_audit(
    db: Session,
    user_id: Optional[int],
    action: str,
    affected_record: str,
    description: str,
) -> None:
    entry = SystemAuditLog(
        user_id=user_id,
        action=action,
        affected_record=affected_record,
        description=description,
    )
    db.add(entry)
