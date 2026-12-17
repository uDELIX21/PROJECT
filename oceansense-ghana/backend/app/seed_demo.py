"""Demonstration dataset seeder & remover for OceanSense Ghana.

All demonstration locations are flagged is_demonstration=True and
all demonstration observations use provenance_type='simulated_demo'
with explicit SIMULATED labeling.
"""
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.models import (
    EnvironmentalObservation,
    IncidentReport,
    MonitoringLocation,
    ObservationAuditLog,
    SystemAuditLog,
)
import json
from app.utils import obs_snapshot

DEMO_LOCATIONS = [
    {
        "location_name": "Labadi Beach Coastal Station (Demonstration)",
        "region": "Greater Accra",
        "description": "Demonstration monitoring site representing urban coastal waters near Labadi, Accra. No live physical sensor is deployed at this prototype site.",
        "latitude": 5.5608,
        "longitude": -0.1456,
        "is_demonstration": True,
        "has_active_sensor": False,
    },
    {
        "location_name": "Jamestown Harbour Sampling Point (Demonstration)",
        "region": "Greater Accra",
        "description": "Demonstration monitoring site representing artisanal fishing landing waters in Jamestown, Accra.",
        "latitude": 5.5335,
        "longitude": -0.2116,
        "is_demonstration": True,
        "has_active_sensor": False,
    },
    {
        "location_name": "Tema Port Outer Coastal Zone (Demonstration)",
        "region": "Greater Accra",
        "description": "Demonstration monitoring site representing industrial port-adjacent coastal waters near Tema.",
        "latitude": 5.6226,
        "longitude": 0.0082,
        "is_demonstration": True,
        "has_active_sensor": False,
    },
    {
        "location_name": "Cape Coast Castle Shoreline (Demonstration)",
        "region": "Central Region",
        "description": "Demonstration monitoring site representing Central Region coastal waters near Cape Coast.",
        "latitude": 5.1036,
        "longitude": -1.2414,
        "is_demonstration": True,
        "has_active_sensor": False,
    },
    {
        "location_name": "Takoradi Harbour Approach (Demonstration)",
        "region": "Western Region",
        "description": "Demonstration monitoring site representing Western Region coastal waters near Sekondi-Takoradi.",
        "latitude": 4.8845,
        "longitude": -1.7554,
        "is_demonstration": True,
        "has_active_sensor": False,
    },
]


def seed_demonstration_data(db: Session, actor_user_id: int | None = None) -> dict:
    created_locs = 0
    created_obs = 0
    created_inc = 0

    loc_map = {}
    for loc_data in DEMO_LOCATIONS:
        existing = (
            db.query(MonitoringLocation)
            .filter(MonitoringLocation.location_name == loc_data["location_name"])
            .first()
        )
        if existing:
            loc_map[loc_data["location_name"]] = existing
        else:
            loc = MonitoringLocation(**loc_data)
            db.add(loc)
            db.flush()
            loc_map[loc_data["location_name"]] = loc
            created_locs += 1

    now = datetime.now(timezone.utc)
    demo_observations = [
        # Labadi (6 monthly points, validated)
        ("OBS-SIM-LAB-01", "Labadi Beach Coastal Station (Demonstration)", 150, 8.12, 27.4, 34.8, 6.4, "validated", "SIMULATED: Demonstration baseline reading."),
        ("OBS-SIM-LAB-02", "Labadi Beach Coastal Station (Demonstration)", 120, 8.09, 27.9, 34.9, 6.2, "validated", "SIMULATED: Demonstration coastal reading."),
        ("OBS-SIM-LAB-03", "Labadi Beach Coastal Station (Demonstration)", 90, 8.06, 28.2, 35.1, 6.1, "validated", "SIMULATED: Demonstration coastal reading."),
        ("OBS-SIM-LAB-04", "Labadi Beach Coastal Station (Demonstration)", 60, 8.08, 26.8, 35.0, 6.5, "validated", "SIMULATED: Demonstration upwelling-season reading."),
        ("OBS-SIM-LAB-05", "Labadi Beach Coastal Station (Demonstration)", 30, 8.04, 27.1, 34.7, 6.3, "validated", "SIMULATED: Demonstration coastal reading."),
        ("OBS-SIM-LAB-06", "Labadi Beach Coastal Station (Demonstration)", 5, 7.72, 28.6, 33.9, 5.4, "under_review", "SIMULATED: Low-pH screening flag test record (under review, not public)."),
        # Jamestown
        ("OBS-SIM-JAM-01", "Jamestown Harbour Sampling Point (Demonstration)", 110, 8.05, 27.6, 34.6, 5.9, "validated", "SIMULATED: Demonstration landing-beach reading."),
        ("OBS-SIM-JAM-02", "Jamestown Harbour Sampling Point (Demonstration)", 75, 8.02, 28.0, 34.5, 5.8, "validated", "SIMULATED: Demonstration landing-beach reading."),
        ("OBS-SIM-JAM-03", "Jamestown Harbour Sampling Point (Demonstration)", 25, 7.99, 28.4, 34.4, 5.7, "validated", "SIMULATED: Demonstration landing-beach reading."),
        # Tema
        ("OBS-SIM-TEM-01", "Tema Port Outer Coastal Zone (Demonstration)", 100, 8.01, 28.1, 35.2, 5.6, "validated", "SIMULATED: Demonstration port-adjacent reading."),
        ("OBS-SIM-TEM-02", "Tema Port Outer Coastal Zone (Demonstration)", 45, 7.96, 28.5, 35.3, 5.3, "validated", "SIMULATED: Demonstration port-adjacent reading."),
        ("OBS-SIM-TEM-03", "Tema Port Outer Coastal Zone (Demonstration)", 10, 7.98, 28.3, 35.0, None, "unreviewed", "SIMULATED: Unreviewed reading with missing dissolved oxygen."),
        # Cape Coast
        ("OBS-SIM-CAP-01", "Cape Coast Castle Shoreline (Demonstration)", 80, 8.11, 26.9, 35.0, 6.6, "validated", "SIMULATED: Demonstration Central Region reading."),
        ("OBS-SIM-CAP-02", "Cape Coast Castle Shoreline (Demonstration)", 20, 8.10, 27.2, 35.1, 6.5, "validated", "SIMULATED: Demonstration Central Region reading."),
        # Takoradi
        ("OBS-SIM-TAK-01", "Takoradi Harbour Approach (Demonstration)", 65, 8.07, 27.0, 35.2, 6.2, "validated", "SIMULATED: Demonstration Western Region reading."),
        ("OBS-SIM-TAK-02", "Takoradi Harbour Approach (Demonstration)", 15, 8.05, 27.3, 35.1, 6.1, "validated", "SIMULATED: Demonstration Western Region reading."),
    ]

    for code, loc_name, days_ago, ph, temp, sal, do, vstatus, notes in demo_observations:
        if db.query(EnvironmentalObservation).filter(EnvironmentalObservation.observation_code == code).first():
            continue
        loc = loc_map[loc_name]
        obs = EnvironmentalObservation(
            observation_code=code,
            location_id=loc.id,
            latitude=loc.latitude,
            longitude=loc.longitude,
            observation_date=now - timedelta(days=days_ago),
            ph=ph,
            temperature=temp,
            salinity=sal,
            dissolved_oxygen=do,
            measurement_method="SIMULATED — Glass electrode pH & multiparameter sonde protocol",
            instrument="SIMULATED — Demonstration Multiparameter Probe",
            data_source="SIMULATED DEMONSTRATION DATASET (Not real Ghanaian measurements)",
            provenance_type="simulated_demo",
            researcher_id=actor_user_id,
            verification_status=vstatus,
            notes=notes,
        )
        db.add(obs)
        db.flush()
        db.add(
            ObservationAuditLog(
                observation_id=obs.id,
                user_id=actor_user_id,
                action="DEMO_SEEDED",
                previous_values=None,
                new_values=json.dumps(obs_snapshot(obs)),
            )
        )
        created_obs += 1

    demo_incidents = [
        (
            "OSG-DEMO-0001",
            "SIMULATED: Plastic debris accumulation along Labadi shoreline",
            "Marine plastic pollution",
            "Demonstration incident report illustrating how coastal plastic waste sightings are documented and tracked.",
            "Labadi Beach East (Demonstration)",
            5.5612,
            -0.1449,
            18,
            "verified",
        ),
        (
            "OSG-DEMO-0002",
            "SIMULATED: Suspected oily sheen near fishing harbour",
            "Oil pollution or suspected oil spills",
            "Demonstration incident report illustrating an oil-sheen report currently under review by researchers.",
            "Tema Fishing Harbour (Demonstration)",
            5.6382,
            0.0124,
            7,
            "under_review",
        ),
        (
            "OSG-DEMO-0003",
            "SIMULATED: Coastal mangrove clearing observation",
            "Coastal habitat degradation",
            "Demonstration incident report illustrating habitat degradation tracking.",
            "Sakumo Lagoon Estuary (Demonstration)",
            5.6195,
            -0.0258,
            3,
            "submitted",
        ),
    ]

    for ref, title, cat, desc, loc_desc, lat, lon, days_ago, st in demo_incidents:
        if db.query(IncidentReport).filter(IncidentReport.reference_number == ref).first():
            continue
        inc = IncidentReport(
            reference_number=ref,
            title=title,
            category=cat,
            description=desc,
            location_description=loc_desc,
            latitude=lat,
            longitude=lon,
            incident_date=now - timedelta(days=days_ago),
            contact_information=None,
            status=st,
            is_demonstration=True,
            internal_notes="Demonstration record for testing workflow.",
        )
        db.add(inc)
        created_inc += 1

    db.add(
        SystemAuditLog(
            user_id=actor_user_id,
            action="DEMO_DATA_SEEDED",
            affected_record="system:demo_data",
            description=f"Seeded {created_locs} demo locations, {created_obs} simulated observations, {created_inc} demo incidents.",
        )
    )
    db.commit()
    return {
        "locations_created": created_locs,
        "observations_created": created_obs,
        "incidents_created": created_inc,
    }


def clear_demonstration_data(db: Session, actor_user_id: int | None = None) -> dict:
    obs_deleted = (
        db.query(EnvironmentalObservation)
        .filter(EnvironmentalObservation.provenance_type == "simulated_demo")
        .delete(synchronize_session=False)
    )
    inc_deleted = (
        db.query(IncidentReport)
        .filter(IncidentReport.is_demonstration == True)  # noqa: E712
        .delete(synchronize_session=False)
    )
    # Only delete demo locations that have no remaining real observations
    demo_locs = (
        db.query(MonitoringLocation)
        .filter(MonitoringLocation.is_demonstration == True)  # noqa: E712
        .all()
    )
    locs_deleted = 0
    for loc in demo_locs:
        remaining = (
            db.query(EnvironmentalObservation)
            .filter(EnvironmentalObservation.location_id == loc.id)
            .count()
        )
        if remaining == 0:
            db.delete(loc)
            locs_deleted += 1

    db.add(
        SystemAuditLog(
            user_id=actor_user_id,
            action="DEMO_DATA_CLEARED",
            affected_record="system:demo_data",
            description=f"Removed {obs_deleted} simulated observations, {inc_deleted} demo incidents, and {locs_deleted} unused demo locations.",
        )
    )
    db.commit()
    return {
        "observations_deleted": obs_deleted,
        "incidents_deleted": inc_deleted,
        "locations_deleted": locs_deleted,
    }
