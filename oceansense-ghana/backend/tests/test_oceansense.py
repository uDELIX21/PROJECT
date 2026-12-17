import os
import shutil
import sys
import tempfile
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

_TEST_TMP_DIR = Path(tempfile.mkdtemp(prefix="oceansense_pytest_"))
os.environ["OCEANSENSE_DB_PATH"] = str(_TEST_TMP_DIR / "test_oceansense.db")
os.environ["OCEANSENSE_UPLOAD_DIR"] = str(_TEST_TMP_DIR / "uploads")
os.environ["OCEANSENSE_BACKUP_DIR"] = str(_TEST_TMP_DIR / "backups")

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.security import hash_password  # noqa: E402
from app.seed_demo import seed_demonstration_data  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        admin = User(
            full_name="Test Admin",
            email="admin@oceansense.test",
            password_hash=hash_password("AdminPass123"),
            role="admin",
            account_status="active",
        )
        researcher = User(
            full_name="Test Researcher",
            email="researcher@oceansense.test",
            password_hash=hash_password("ResearchPass123"),
            role="researcher",
            account_status="active",
        )
        db.add_all([admin, researcher])
        db.commit()
        db.refresh(admin)
        seed_demonstration_data(db, actor_user_id=admin.id)
    finally:
        db.close()

    with TestClient(app) as c:
        yield c
    shutil.rmtree(_TEST_TMP_DIR, ignore_errors=True)


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_public_dashboard_loads_without_login(client: TestClient):
    res = client.get("/api/public/summary")
    assert res.status_code == 200
    data = res.json()
    assert data["counts"]["approved_observations"] > 0
    assert data["counts"]["monitoring_locations"] >= 5
    assert "water_quality_trends" in data


def test_public_users_cannot_see_unapproved_observations(client: TestClient):
    res = client.get("/api/observations")
    assert res.status_code == 200
    obs_list = res.json()
    assert len(obs_list) > 0
    assert all(o["verification_status"] == "validated" for o in obs_list)


def test_public_cannot_access_restricted_endpoints(client: TestClient):
    assert client.post("/api/observations", json={}).status_code == 401
    assert client.get("/api/incidents").status_code == 401
    assert client.get("/api/users").status_code == 401
    assert client.get("/api/exports/observations.csv").status_code == 401
    assert client.post("/api/admin/backup").status_code == 401


def test_public_incident_submission_tracking_duplicate_and_attachment(client: TestClient):
    fake_png = b"\x89PNG\r\n\x1a\n" + b"0" * 128
    res = client.post(
        "/api/incidents",
        data={
            "title": "Plastic waste on Jamestown shore",
            "category": "Marine plastic pollution",
            "description": "Large accumulation of plastic bottles and nets observed after high tide.",
            "location_description": "Jamestown Harbour East",
            "incident_date": "2026-12-08T10:30:00Z",
            "latitude": "5.5335",
            "longitude": "-0.2116",
            "contact_information": "private-citizen@example.com / 0240000000",
        },
        files={"evidence": ("shore_plastic.png", fake_png, "image/png")},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    ref = body["reference_number"]
    assert ref.startswith("OSG-")
    assert body["status"] == "submitted"
    assert len(body["incident"]["attachments"]) == 1
    assert "contact_information" not in body["incident"]

    # Duplicate report warning triggers on similar submission
    dup = client.post(
        "/api/incidents",
        data={
            "title": "More plastic waste at Jamestown",
            "category": "Marine plastic pollution",
            "description": "Second sighting of plastic debris along the same shoreline.",
            "location_description": "Jamestown Harbour East",
            "incident_date": "2026-12-08T12:00:00Z",
        },
    )
    assert dup.status_code == 201
    assert dup.json()["duplicate_warning"] is not None

    # Track status publicly without exposing contact info
    track = client.get(f"/api/incidents/track/{ref}")
    assert track.status_code == 200
    t_data = track.json()
    assert t_data["reference_number"] == ref
    assert "contact_information" not in t_data
    assert "internal_notes" not in t_data


def test_persistence_across_app_restart(client: TestClient):
    # Re-instantiate TestClient to simulate server restart reading the same SQLite DB
    with TestClient(app) as restarted_client:
        res = restarted_client.get("/api/incidents/public")
        assert res.status_code == 200
        titles = [i["title"] for i in res.json()]
        assert "Plastic waste on Jamestown shore" in titles


def test_invalid_file_upload_rejected(client: TestClient):
    res = client.post(
        "/api/incidents",
        data={
            "title": "Invalid file upload test",
            "category": "Illegal dumping",
            "description": "Testing rejection of executable file uploads.",
            "location_description": "Labadi",
            "incident_date": "2026-12-08T11:00:00Z",
        },
        files={"evidence": ("malware.exe", b"MZ1234", "application/x-msdownload")},
    )
    assert res.status_code == 422


def test_researcher_observations_workflow_and_rbac(client: TestClient):
    token = _login(client, "researcher@oceansense.test", "ResearchPass123")
    headers = {"Authorization": f"Bearer {token}"}

    # Researcher cannot access admin endpoints
    assert client.get("/api/users", headers=headers).status_code == 403
    assert client.post("/api/admin/backup", headers=headers).status_code == 403

    # Researcher can enter an observation (starts as unreviewed, never auto-validated)
    locs = client.get("/api/locations").json()
    loc_id = locs[0]["id"]
    create_res = client.post(
        "/api/observations",
        headers=headers,
        json={
            "location_id": loc_id,
            "observation_date": "2026-12-08T09:00:00Z",
            "ph": 7.65,
            "temperature": 27.5,
            "salinity": 34.9,
            "dissolved_oxygen": None,
            "measurement_method": "Multiparameter sonde calibration",
            "instrument": "YSI ProDSS",
            "data_source": "Field Survey Test",
            "provenance_type": "manually_entered",
            "notes": "Test field measurement with missing DO.",
        },
    )
    assert create_res.status_code == 201, create_res.text
    obs = create_res.json()
    assert obs["verification_status"] == "unreviewed"
    assert obs["dissolved_oxygen"] is None
    assert len(obs["anomaly_flags"]) >= 1

    # Public cannot see this unreviewed observation
    public_obs = client.get("/api/observations").json()
    assert all(o["id"] != obs["id"] for o in public_obs)
    assert client.get(f"/api/observations/{obs['id']}").status_code == 403

    # Audit log recorded creation
    audit_res = client.get(f"/api/observations/{obs['id']}/audit", headers=headers)
    assert audit_res.status_code == 200
    assert len(audit_res.json()) >= 1


def test_analysis_and_insufficient_data_notice(client: TestClient):
    res = client.get("/api/analysis")
    assert res.status_code == 200
    data = res.json()
    assert data["total_observations"] > 0
    assert len(data["location_comparison"]) >= 5


def test_admin_user_management_csv_export_backup_restore_and_demo_clear(client: TestClient):
    token = _login(client, "admin@oceansense.test", "AdminPass123")
    headers = {"Authorization": f"Bearer {token}"}

    # Create and suspend researcher
    u_res = client.post(
        "/api/users",
        headers=headers,
        json={
            "full_name": "New Coastal Researcher",
            "email": "coastal.res@oceansense.test",
            "password": "StrongPassword99",
            "role": "researcher",
        },
    )
    assert u_res.status_code == 201, u_res.text
    new_user_id = u_res.json()["id"]

    s_res = client.patch(
        f"/api/users/{new_user_id}",
        headers=headers,
        json={"account_status": "suspended"},
    )
    assert s_res.status_code == 200
    assert s_res.json()["account_status"] == "suspended"

    # CSV export works
    csv_res = client.get("/api/exports/observations.csv?include_simulated=true", headers=headers)
    assert csv_res.status_code == 200
    assert "Observation Code" in csv_res.text
    assert "OBS-SIM-LAB-01" in csv_res.text

    # Backup before clearing demo data
    b_res = client.post("/api/admin/backup", headers=headers)
    assert b_res.status_code == 200, b_res.text
    backup_filename = b_res.json()["filename"]

    # Clear demo data
    clear_res = client.delete("/api/admin/demo/clear", headers=headers)
    assert clear_res.status_code == 200
    assert clear_res.json()["observations_deleted"] > 0

    # Restore backup and verify demo data is back
    r_res = client.post(f"/api/admin/restore?filename={backup_filename}", headers=headers)
    assert r_res.status_code == 200, r_res.text
    summary_after = client.get("/api/public/summary").json()
    assert summary_after["counts"]["approved_observations"] > 0


def test_phase1_scientific_integrity_separation_and_structured_anomalies(client: TestClient):
    # Public summary with include_simulated=false must exclude simulated_demo records
    res_no_sim = client.get("/api/public/summary?include_simulated=false")
    assert res_no_sim.status_code == 200
    data_no_sim = res_no_sim.json()
    assert data_no_sim["include_simulated"] is False
    assert all(o["provenance_type"] != "simulated_demo" for o in data_no_sim["recent_observations"])
    assert all(not t["is_simulated"] for t in data_no_sim["water_quality_trends"])

    # Public summary with include_simulated=true includes demo records with explicit provenance
    res_with_sim = client.get("/api/public/summary?include_simulated=true")
    assert res_with_sim.status_code == 200
    data_with_sim = res_with_sim.json()
    assert data_with_sim["include_simulated"] is True
    assert data_with_sim["counts"]["simulated_approved_observations"] > 0

    # Analysis endpoint returns structured, explainable screening flags for flagged records
    token = _login(client, "researcher@oceansense.test", "ResearchPass123")
    headers = {"Authorization": f"Bearer {token}"}
    an_res = client.get("/api/analysis?verification_status=unreviewed", headers=headers)
    assert an_res.status_code == 200
    an_data = an_res.json()
    assert len(an_data["anomaly_flags"]) >= 1
    first_flagged = an_data["anomaly_flags"][0]
    assert "structured_flags" in first_flagged
    assert len(first_flagged["structured_flags"]) >= 1
    sf = first_flagged["structured_flags"][0]
    assert sf["requires_manual_review"] is True
    assert "rule" in sf and "reason" in sf and "recorded_value" in sf


def test_phase2_security_headers_magic_bytes_and_backup_restore_hardening(client: TestClient):
    # Security headers present on API responses
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.headers.get("x-content-type-options") == "nosniff"
    assert health.headers.get("x-frame-options") == "SAMEORIGIN"
    assert health.headers.get("referrer-policy") == "strict-origin-when-cross-origin"

    # Spoofed extension (.png filename with MZ executable header) is rejected via magic-byte check
    spoofed = client.post(
        "/api/incidents",
        data={
            "title": "Spoofed image upload test",
            "category": "Illegal dumping",
            "description": "Testing magic-byte validation against disguised executables.",
            "location_description": "Tema",
            "incident_date": "2026-12-08T11:30:00Z",
        },
        files={"evidence": ("disguised.png", b"MZ\x90\x00\x03\x00\x00\x00", "image/png")},
    )
    assert spoofed.status_code == 422

    # Valid PNG attachment download includes X-Content-Type-Options: nosniff
    token = _login(client, "admin@oceansense.test", "AdminPass123")
    headers = {"Authorization": f"Bearer {token}"}
    incidents = client.get("/api/incidents", headers=headers).json()
    att_id = None
    for inc in incidents:
        if inc.get("attachments"):
            att_id = inc["attachments"][0]["id"]
            break
    assert att_id is not None
    dl = client.get(f"/api/incidents/attachments/{att_id}", headers=headers)
    assert dl.status_code == 200
    assert dl.headers.get("x-content-type-options") == "nosniff"

    # Backup + restore creates pre_restore safety archive, passes PRAGMA integrity_check, and logs BACKUP_RESTORED
    b_res = client.post("/api/admin/backup", headers=headers)
    assert b_res.status_code == 200
    backup_filename = b_res.json()["filename"]

    r_res = client.post(f"/api/admin/restore?filename={backup_filename}", headers=headers)
    assert r_res.status_code == 200, r_res.text
    r_data = r_res.json()
    assert r_data["integrity_check"] == "ok"
    assert r_data["pre_restore_backup"].startswith("pre_restore_")

    from app.config import BACKUP_DIR
    assert (BACKUP_DIR / r_data["pre_restore_backup"]).exists()

    logs = client.get("/api/admin/audit-logs?limit=20", headers=headers).json()
    assert any(entry["action"] == "BACKUP_RESTORED" for entry in logs)


def test_next_priorities_duplicate_linking_history_calibration_schedules_and_dq_summary(client: TestClient):
    # 1. Submit two incidents and link the second as duplicate of the first
    inc1 = client.post(
        "/api/incidents",
        data={
            "title": "Primary Jamestown plastic surge",
            "category": "Marine plastic pollution",
            "description": "Large accumulation of plastic waste along Jamestown shoreline.",
            "location_description": "Jamestown Harbour East",
            "incident_date": "2026-12-10T09:00:00Z",
        },
    )
    assert inc1.status_code == 201, inc1.text
    ref1 = inc1.json()["reference_number"]

    inc2 = client.post(
        "/api/incidents",
        data={
            "title": "Follow-up Jamestown plastic surge",
            "category": "Marine plastic pollution",
            "description": "Same shoreline plastic surge reported by another observer.",
            "location_description": "Jamestown Harbour East",
            "incident_date": "2026-12-10T10:00:00Z",
        },
    )
    assert inc2.status_code == 201, inc2.text
    ref2 = inc2.json()["reference_number"]

    token = _login(client, "researcher@oceansense.test", "ResearchPass123")
    headers = {"Authorization": f"Bearer {token}"}
    all_inc = client.get("/api/incidents", headers=headers).json()
    inc2_id = next(i["id"] for i in all_inc if i["reference_number"] == ref2)

    rev = client.patch(
        f"/api/incidents/{inc2_id}/review",
        headers=headers,
        json={
            "status": "under_review",
            "internal_notes": "Linked to primary Jamestown incident.",
            "linked_parent_ref": ref1,
        },
    )
    assert rev.status_code == 200, rev.text
    assert rev.json()["linked_parent_ref"] == ref1

    # Public history endpoint exposes timeline without staff email and shows linked duplicate
    hist2 = client.get(f"/api/incidents/{ref2}/history")
    assert hist2.status_code == 200, hist2.text
    h2 = hist2.json()
    assert h2["linked_parent_ref"] == ref1
    actions = [item["action"] for item in h2["timeline"]]
    assert "INCIDENT_SUBMITTED" in actions
    assert "INCIDENT_REVIEWED" in actions
    assert "INCIDENT_LINKED" in actions
    assert all("researcher@oceansense.test" not in item["summary"] for item in h2["timeline"])

    hist1 = client.get(f"/api/incidents/{ref1}/history")
    assert hist1.status_code == 200
    assert ref2 in hist1.json()["linked_duplicates"]

    # 2. Sampling schedules on MonitoringLocation + calibration/QC metadata on EnvironmentalObservation
    loc_res = client.post(
        "/api/locations",
        headers=headers,
        json={
            "location_name": "Ada Foah Estuary Station",
            "region": "Greater Accra",
            "description": "Estuarine monitoring point for salinity and pH tracking.",
            "latitude": 5.7833,
            "longitude": 0.6333,
            "is_demonstration": False,
            "has_active_sensor": False,
            "sampling_frequency": "Bi-weekly manual survey",
            "next_expected_at": "2026-12-24T09:00:00Z",
        },
    )
    assert loc_res.status_code == 201, loc_res.text
    loc_data = loc_res.json()
    assert loc_data["sampling_frequency"] == "Bi-weekly manual survey"
    assert loc_data["next_expected_at"] is not None

    obs_res = client.post(
        "/api/observations",
        headers=headers,
        json={
            "location_id": loc_data["id"],
            "observation_date": "2026-12-10T11:00:00Z",
            "ph": 7.95,
            "temperature": 28.2,
            "salinity": 29.4,
            "dissolved_oxygen": 6.1,
            "measurement_method": "Multiparameter sonde",
            "instrument": "YSI ProDSS",
            "data_source": "Field Survey",
            "provenance_type": "manually_entered",
            "calibration_date": "2026-12-10T07:30:00Z",
            "sampling_depth_m": 1.5,
            "collection_conditions": "Rising tide, light breeze",
            "qc_status": "passed",
        },
    )
    assert obs_res.status_code == 201, obs_res.text
    obs_data = obs_res.json()
    assert obs_data["sampling_depth_m"] == 1.5
    assert obs_data["collection_conditions"] == "Rising tide, light breeze"
    assert obs_data["qc_status"] == "passed"
    assert obs_data["calibration_date"] is not None

    # 3. Data quality summary in /api/analysis
    an_res = client.get("/api/analysis", headers=headers)
    assert an_res.status_code == 200
    dq = an_res.json()["data_quality_summary"]
    assert dq["total_observations"] >= 1
    assert dq["validated"] >= 0
    assert dq["unreviewed"] >= 1
    assert "missing_parameter_count" in dq
    assert dq["latest_observation_at"] is not None


def test_phase4_schedule_update_qc_filter_and_csv_export_columns(client: TestClient):
    token = _login(client, "researcher@oceansense.test", "ResearchPass123")
    headers = {"Authorization": f"Bearer {token}"}

    # Update sampling schedule on an existing station
    locs = client.get("/api/locations").json()
    target_id = locs[0]["id"]
    patch_res = client.patch(
        f"/api/locations/{target_id}",
        headers=headers,
        json={
            "sampling_frequency": "Monthly coastal campaign",
            "next_expected_at": "2027-01-15T09:00:00Z",
        },
    )
    assert patch_res.status_code == 200, patch_res.text
    assert patch_res.json()["sampling_frequency"] == "Monthly coastal campaign"

    # Filter observations by qc_status=passed
    qc_res = client.get("/api/observations?qc_status=passed", headers=headers)
    assert qc_res.status_code == 200
    assert all(o["qc_status"] == "passed" for o in qc_res.json())

    # Check qc_breakdown in /api/analysis
    an_res = client.get("/api/analysis", headers=headers)
    assert an_res.status_code == 200
    assert "qc_breakdown" in an_res.json()["data_quality_summary"]

    # Check CSV exports include new scientific & duplicate-link columns
    obs_csv = client.get("/api/exports/observations.csv?include_simulated=true", headers=headers)
    assert obs_csv.status_code == 200
    assert "Calibration Date (UTC)" in obs_csv.text
    assert "QC Status" in obs_csv.text

    inc_csv = client.get("/api/exports/incidents.csv?include_simulated=true", headers=headers)
    assert inc_csv.status_code == 200
    assert "Linked Primary Ref" in inc_csv.text


def test_audit_hardening_validation_defaults_csv_safety_and_auth_controls(client: TestClient):
    res_token = _login(client, "researcher@oceansense.test", "ResearchPass123")
    adm_token = _login(client, "admin@oceansense.test", "AdminPass123")
    res_headers = {"Authorization": f"Bearer {res_token}"}
    adm_headers = {"Authorization": f"Bearer {adm_token}"}

    # 1. Public summary defaults include_simulated to False
    pub_default = client.get("/api/public/summary")
    assert pub_default.status_code == 200
    assert pub_default.json()["include_simulated"] is False
    assert all(o["provenance_type"] != "simulated_demo" for o in pub_default.json()["recent_observations"])

    # 2. Researcher cannot self-validate, change provenance, or flip is_demonstration
    locs = client.get("/api/locations").json()
    loc_id = locs[0]["id"]
    created = client.post(
        "/api/observations",
        headers=res_headers,
        json={
            "location_id": loc_id,
            "observation_date": "2026-12-11T09:00:00Z",
            "ph": 8.05,
            "temperature": 27.5,
            "salinity": 35.0,
            "dissolved_oxygen": 6.1,
            "measurement_method": "Multiparameter sonde",
            "instrument": "YSI ProDSS",
            "data_source": "Field Survey",
            "provenance_type": "manually_entered",
        },
    )
    assert created.status_code == 201
    obs_id = created.json()["id"]

    self_val = client.patch(
        f"/api/observations/{obs_id}/status",
        headers=res_headers,
        json={"verification_status": "validated"},
    )
    assert self_val.status_code == 403

    prov_flip = client.patch(
        f"/api/observations/{obs_id}",
        headers=res_headers,
        json={"provenance_type": "instrument_generated"},
    )
    assert prov_flip.status_code == 403

    demo_loc_id = next(l["id"] for l in locs if l["is_demonstration"])
    demo_flip = client.patch(
        f"/api/locations/{demo_loc_id}",
        headers=res_headers,
        json={"is_demonstration": False},
    )
    assert demo_flip.status_code == 403

    # Admin (a different user) CAN validate the researcher's observation, and cannot un-validate via /status
    adm_val = client.patch(
        f"/api/observations/{obs_id}/status",
        headers=adm_headers,
        json={"verification_status": "validated", "review_note": "Verified by admin"},
    )
    assert adm_val.status_code == 200
    assert adm_val.json()["verification_status"] == "validated"

    unval = client.patch(
        f"/api/observations/{obs_id}/status",
        headers=adm_headers,
        json={"verification_status": "unreviewed"},
    )
    assert unval.status_code == 403

    # 3. CSV import enforces measurement ranges and escapes formula injection on export
    bad_csv = "observation_date,ph,temperature,salinity,dissolved_oxygen,notes\n2026-12-11T10:00:00Z,99,500,-5,6.0,=1+1\n"
    imp_bad = client.post(
        "/api/observations/import-csv",
        headers=res_headers,
        data={"location_id": str(loc_id), "data_source": "CSV Test", "provenance_type": "external_dataset"},
        files={"file": ("bad.csv", bad_csv.encode("utf-8"), "text/csv")},
    )
    assert imp_bad.status_code == 200
    assert imp_bad.json()["imported_count"] == 0
    assert len(imp_bad.json()["errors"]) == 1

    formula_obs = client.post(
        "/api/observations",
        headers=res_headers,
        json={
            "location_id": loc_id,
            "observation_date": "2026-12-11T10:30:00Z",
            "ph": 8.02,
            "measurement_method": "Multiparameter sonde",
            "instrument": "YSI ProDSS",
            "data_source": "Field Survey",
            "provenance_type": "manually_entered",
            "notes": "=HYPERLINK(\"http://example.com\",\"click\")",
        },
    )
    assert formula_obs.status_code == 201
    csv_exp = client.get("/api/exports/observations.csv?include_simulated=true", headers=res_headers)
    assert csv_exp.status_code == 200
    assert "\'=HYPERLINK" in csv_exp.text

    # 4. Weak password rejected on /api/auth/register
    weak_reg = client.post(
        "/api/auth/register",
        json={"full_name": "Weak User", "email": "weak@example.org", "password": "aaaaaaaa"},
    )
    assert weak_reg.status_code == 422


def test_commercial_multitenant_telemetry_ingestion_and_alerts(client: TestClient):
    adm_token = _login(client, "admin@oceansense.test", "AdminPass123")
    adm_headers = {"Authorization": f"Bearer {adm_token}"}

    # 1. Admin creates a commercial organization
    org_res = client.post(
        "/api/organizations",
        headers=adm_headers,
        json={
            "name": "Tema Port Compliance Ltd",
            "sector": "port_authority",
            "plan_tier": "enterprise",
            "alert_email": "compliance@temaport.example.com",
        },
    )
    assert org_res.status_code == 201, org_res.text
    org_id = org_res.json()["id"]

    # 2. Admin creates a private monitoring station for that organization
    priv_loc = client.post(
        "/api/locations",
        headers=adm_headers,
        json={
            "location_name": "Tema Berth 11 Private Sonde",
            "region": "Greater Accra",
            "description": "Private port compliance telemetry station.",
            "latitude": 5.6311,
            "longitude": 0.0091,
            "is_demonstration": False,
            "has_active_sensor": True,
            "organization_id": org_id,
            "visibility": "private",
        },
    )
    assert priv_loc.status_code == 201, priv_loc.text
    priv_loc_id = priv_loc.json()["id"]
    assert priv_loc.json()["visibility"] == "private"

    # Public users must NOT see the private station
    pub_locs = client.get("/api/locations").json()
    assert all(l["id"] != priv_loc_id for l in pub_locs)

    # 3. Register an IoT sensor device and get its one-time API key
    dev_res = client.post(
        "/api/telemetry/devices",
        headers=adm_headers,
        json={
            "device_uid": "SONDE-TEMA-B11",
            "name": "YSI EXO2 Berth 11",
            "location_id": priv_loc_id,
            "protocol": "http_webhook",
        },
    )
    assert dev_res.status_code == 201, dev_res.text
    device_key = dev_res.json()["api_key"]
    assert device_key.startswith("osg_dev_")

    # 4. Ingest live telemetry with low DO (3.2 mg/L) -> flags QC and triggers AlertEvent
    ing_res = client.post(
        "/api/telemetry/ingest",
        headers={"X-Device-Key": device_key},
        json={
            "ph": 7.98,
            "temperature": 28.4,
            "salinity": 34.9,
            "dissolved_oxygen": 3.2,
            "sampling_depth_m": 2.0,
        },
    )
    assert ing_res.status_code == 201, ing_res.text
    ing_data = ing_res.json()
    assert ing_data["visibility"] == "private"
    assert ing_data["qc_status"] == "flagged"
    assert ing_data["alerts_triggered"] >= 1

    # 5. List and acknowledge the triggered alert
    alerts = client.get("/api/alerts?status=open", headers=adm_headers).json()
    match = next((a for a in alerts if a["location_id"] == priv_loc_id and a["parameter"] == "Dissolved Oxygen"), None)
    assert match is not None
    ack = client.patch(f"/api/alerts/{match['id']}?new_status=acknowledged", headers=adm_headers)
    assert ack.status_code == 200
    assert ack.json()["status"] == "acknowledged"


def test_hybrid_assistant_grounding_and_guardrails(client: TestClient):
    # 1. Status endpoint reports offline_grounded when no external key is set
    st = client.get("/api/assistant/status")
    assert st.status_code == 200
    assert st.json()["mode"] in ("offline_grounded", "hybrid_gemini", "hybrid_ollama")

    # 2. Off-topic question is blocked by the OceanSense-only guardrail
    off = client.post("/api/assistant/ask", json={"question": "Give me a recipe for jollof rice"})
    assert off.status_code == 200
    off_data = off.json()
    assert off_data["in_scope"] is False
    assert "OceanSense Ghana marine assistant" in off_data["answer"]

    # 3. Organism / ocean body question uses curated Ghana marine KB
    bio = client.post(
        "/api/assistant/ask",
        json={"question": "How does ocean acidification affect oysters and sardinella in Ghana?"},
    )
    assert bio.status_code == 200
    bio_data = bio.json()
    assert bio_data["in_scope"] is True
    assert "oyster" in bio_data["answer"].lower() or "calcif" in bio_data["answer"].lower()

    # 4. Private tenant station data is never leaked to anonymous assistant queries
    adm_token = _login(client, "admin@oceansense.test", "AdminPass123")
    admin_headers = {"Authorization": f"Bearer {adm_token}"}
    org_res = client.post(
        "/api/organizations",
        headers=admin_headers,
        json={"name": "Secret Marine Lab", "sector": "academic_civic", "plan_tier": "pro"},
    )
    assert org_res.status_code == 201, org_res.text
    org_id = org_res.json()["id"]
    priv_loc = client.post(
        "/api/locations",
        headers=admin_headers,
        json={
            "location_name": "Classified Private Jetty",
            "region": "Western Region",
            "description": "Private lab jetty.",
            "latitude": 4.88,
            "longitude": -1.75,
            "visibility": "private",
            "organization_id": org_id,
        },
    )
    assert priv_loc.status_code == 201, priv_loc.text

    anon_probe = client.post(
        "/api/assistant/ask",
        json={"question": "What are the latest readings at Classified Private Jetty?"},
    )
    assert anon_probe.status_code == 200
    assert "Classified Private Jetty" not in anon_probe.json()["answer"]


def test_research_knowledge_base_50_year_corpus_and_admin_upload(client: TestClient):
    # 1. Seeded 50-year research corpus is available and searchable
    res_list = client.get("/api/assistant/research")
    assert res_list.status_code == 200
    docs = res_list.json()
    assert len(docs) >= 8
    assert any("50-Year" in d["title"] for d in docs)

    # 2. Assistant cites seeded 50-year research on ocean acidification / heat uptake
    ask_res = client.post(
        "/api/assistant/ask",
        json={"question": "What do 50 years of ocean acidification and Station ALOHA research show?"},
    )
    assert ask_res.status_code == 200
    data = ask_res.json()
    assert data["in_scope"] is True
    assert "0.0018" in data["answer"] or "aloha" in data["answer"].lower()
    assert any("NOAA" in s or "IPCC" in s for s in data["sources"])

    # 3. Admin can add a custom research study and query it immediately
    adm_token = _login(client, "admin@oceansense.test", "AdminPass123")
    adm_headers = {"Authorization": f"Bearer {adm_token}"}
    add_res = client.post(
        "/api/assistant/research",
        headers=adm_headers,
        json={
            "title": "Elmina Lagoon Bivalve Baseline 2026",
            "source_attribution": "UENR Coastal Study 2026",
            "topic": "Marine Organisms",
            "year_range": "2020–2026",
            "content": (
                "Field transects in Elmina Lagoon recorded Crassostrea tulipa oyster spat density peaking at "
                "salinity 24.5 PSU and pH 7.96 during the dry-season tidal exchange."
            ),
        },
    )
    assert add_res.status_code == 201, add_res.text
    doc_id = add_res.json()["id"]

    rag_res = client.post(
        "/api/assistant/ask",
        json={"question": "What did the Elmina Lagoon Bivalve Baseline find about Crassostrea spat density?"},
    )
    assert rag_res.status_code == 200
    assert "24.5" in rag_res.json()["answer"] or "elmina" in rag_res.json()["answer"].lower()

    # 4. Admin can delete custom study
    del_res = client.delete(f"/api/assistant/research/{doc_id}", headers=adm_headers)
    assert del_res.status_code == 200

def test_assistant_answers_ph_drop_question_directly(client: TestClient):
    res = client.post(
        "/api/assistant/ask",
        json={"question": "i need to know what will happen when the pH decreases below 7"},
    )
    assert res.status_code == 200
    ans = res.json()["answer"]
    assert "acidic" in ans.lower()
    assert "calcifying" in ans.lower() or "oysters" in ans.lower()
    assert "Latest visible station data" not in ans
