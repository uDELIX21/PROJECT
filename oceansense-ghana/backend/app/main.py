import logging
import os
import uuid
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

logger = logging.getLogger("oceansense")

from app.config import FRONTEND_DIST_DIR
from app.database import Base, engine
from app.research_seed import ensure_research_fts_and_seed
from app.routers import admin, analysis, assistant, auth, community, incidents, locations, observations, telemetry

_IS_PROD = os.environ.get("OCEANSENSE_ENV", "").strip().lower() == "production"

app = FastAPI(
    title="OceanSense Ghana API",
    description="Local marine water quality, ocean acidification monitoring, and public incident reporting platform.",
    version="1.0.0",
    docs_url=None if _IS_PROD else "/docs",
    redoc_url=None if _IS_PROD else "/redoc",
    openapi_url=None if _IS_PROD else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data: https://*.tile.openstreetmap.org; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'",
    )
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    correlation_id = uuid.uuid4().hex[:12]
    logger.exception(
        "Unhandled exception [correlation_id=%s] on %s %s",
        correlation_id,
        request.method,
        request.url.path,
        exc_info=exc,
    )
    return JSONResponse(
        status_code=500,
        content={
            "detail": "An unexpected internal error occurred.",
            "correlation_id": correlation_id,
        },
    )


def _ensure_public_role_constraint():
    with engine.begin() as conn:
        row = conn.exec_driver_sql(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'"
        ).fetchone()
        if not row or not row[0]:
            return
        create_sql = row[0]
        if "'public'" in create_sql:
            return
        conn.exec_driver_sql("PRAGMA foreign_keys=OFF;")
        conn.exec_driver_sql(
            """
            CREATE TABLE users_new (
                id INTEGER NOT NULL PRIMARY KEY,
                full_name VARCHAR(150) NOT NULL,
                email VARCHAR(255) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                role VARCHAR(32) NOT NULL DEFAULT 'researcher',
                account_status VARCHAR(32) NOT NULL DEFAULT 'active',
                created_at DATETIME NOT NULL,
                CONSTRAINT ck_users_role CHECK (role IN ('public', 'researcher', 'admin')),
                CONSTRAINT ck_users_status CHECK (account_status IN ('active', 'suspended'))
            );
            """
        )
        conn.exec_driver_sql(
            """
            INSERT INTO users_new (id, full_name, email, password_hash, role, account_status, created_at)
            SELECT id, full_name, email, password_hash, role, account_status, created_at FROM users;
            """
        )
        conn.exec_driver_sql("DROP TABLE users;")
        conn.exec_driver_sql("ALTER TABLE users_new RENAME TO users;")
        conn.exec_driver_sql("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);")
        conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_users_id ON users (id);")
        conn.exec_driver_sql("PRAGMA foreign_keys=ON;")



def _ensure_community_columns():
    with engine.begin() as conn:
        cols = {
            row[1]
            for row in conn.exec_driver_sql("PRAGMA table_info(community_messages)").fetchall()
        }
        if not cols:
            return
        if "linked_ref" not in cols:
            conn.exec_driver_sql("ALTER TABLE community_messages ADD COLUMN linked_ref VARCHAR(120);")
        if "is_pinned" not in cols:
            conn.exec_driver_sql("ALTER TABLE community_messages ADD COLUMN is_pinned BOOLEAN NOT NULL DEFAULT 0;")
        if "helpful_count" not in cols:
            conn.exec_driver_sql("ALTER TABLE community_messages ADD COLUMN helpful_count INTEGER NOT NULL DEFAULT 0;")





def _ensure_scientific_and_incident_columns():
    with engine.begin() as conn:
        loc_cols = {
            row[1]
            for row in conn.exec_driver_sql("PRAGMA table_info(monitoring_locations)").fetchall()
        }
        if loc_cols:
            if "sampling_frequency" not in loc_cols:
                conn.exec_driver_sql("ALTER TABLE monitoring_locations ADD COLUMN sampling_frequency VARCHAR(80);")
            if "next_expected_at" not in loc_cols:
                conn.exec_driver_sql("ALTER TABLE monitoring_locations ADD COLUMN next_expected_at DATETIME;")

        obs_cols = {
            row[1]
            for row in conn.exec_driver_sql("PRAGMA table_info(environmental_observations)").fetchall()
        }
        if obs_cols:
            if "calibration_date" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN calibration_date DATETIME;")
            if "sampling_depth_m" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN sampling_depth_m FLOAT;")
            if "collection_conditions" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN collection_conditions VARCHAR(255);")
            if "qc_status" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN qc_status VARCHAR(40) NOT NULL DEFAULT 'pending_qc';")
            if "ph_scale" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN ph_scale VARCHAR(30);")
            if "sensor_id" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN sensor_id VARCHAR(120);")
            if "do_method" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN do_method VARCHAR(60);")
            if "measurement_uncertainty" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN measurement_uncertainty VARCHAR(120);")

        inc_cols = {
            row[1]
            for row in conn.exec_driver_sql("PRAGMA table_info(incident_reports)").fetchall()
        }
        if inc_cols:
            if "linked_parent_ref" not in inc_cols:
                conn.exec_driver_sql("ALTER TABLE incident_reports ADD COLUMN linked_parent_ref VARCHAR(40);")


def _ensure_commercial_columns():
    with engine.begin() as conn:
        user_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(users)").fetchall()}
        if user_cols and "organization_id" not in user_cols:
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN organization_id INTEGER;")

        loc_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(monitoring_locations)").fetchall()}
        if loc_cols:
            if "organization_id" not in loc_cols:
                conn.exec_driver_sql("ALTER TABLE monitoring_locations ADD COLUMN organization_id INTEGER;")
            if "visibility" not in loc_cols:
                conn.exec_driver_sql("ALTER TABLE monitoring_locations ADD COLUMN visibility VARCHAR(20) NOT NULL DEFAULT 'public';")

        obs_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(environmental_observations)").fetchall()}
        if obs_cols:
            if "organization_id" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN organization_id INTEGER;")
            if "visibility" not in obs_cols:
                conn.exec_driver_sql("ALTER TABLE environmental_observations ADD COLUMN visibility VARCHAR(20) NOT NULL DEFAULT 'public';")


def _seed_starter_community_messages():
    from app.database import SessionLocal
    from app.models import CommunityMessage

    db = SessionLocal()
    try:
        if db.query(CommunityMessage).count() > 0:
            return
        starters = [
            CommunityMessage(
                user_id=None,
                author_name="OceanSense Ghana Team",
                author_role="admin",
                topic="General",
                is_pinned=True,
                helpful_count=2,
                body="Welcome to the OceanSense Ghana Community Hub! Use this space to ask water-quality questions, share field notes, and coordinate coastal cleanups. To submit formal pollution evidence with GPS & tracking IDs, use the Report Incident page.",
            ),
            CommunityMessage(
                user_id=None,
                author_name="Coastal Monitoring Lead",
                author_role="researcher",
                topic="Water Quality",
                is_pinned=False,
                helpful_count=1,
                linked_ref="Labadi Beach Station",
                body="Remember: a single low pH reading does not prove ocean acidification on its own. We track multi-month calibrated pH, temperature (°C), salinity (PSU), and dissolved oxygen (mg/L) together.",
            ),
            CommunityMessage(
                user_id=None,
                author_name="UENR Field Volunteer",
                author_role="public",
                topic="Coastal Cleanup",
                is_pinned=False,
                helpful_count=1,
                linked_ref="Jamestown Harbour",
                body="Planning a weekend shoreline plastic audit near Jamestown Harbour. Reply here if you'd like to join or share tide timing!",
            ),
        ]
        db.add_all(starters)
        db.commit()
    finally:
        db.close()


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    _ensure_public_role_constraint()
    _ensure_community_columns()
    _ensure_scientific_and_incident_columns()
    _ensure_commercial_columns()
    _seed_starter_community_messages()
    ensure_research_fts_and_seed()


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "OceanSense Ghana"}


app.include_router(auth.router)
app.include_router(locations.router)
app.include_router(observations.router)
app.include_router(incidents.router)
app.include_router(analysis.router)
app.include_router(admin.router)
app.include_router(community.router)
app.include_router(telemetry.router)
app.include_router(assistant.router)

# Serve built React frontend when available (single-command local Windows deployment)
if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and FRONTEND_DIST_DIR in candidate.parents:
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
