from collections import defaultdict
import sqlite3
import tempfile
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from pydantic import BaseModel, Field
from app.advisory_store import load_advisory, save_advisory
from app.config import BACKUP_DIR, DB_PATH, HOST, MAX_UPLOAD_MB, PORT, UPLOAD_DIR
from app.database import SessionLocal, engine, get_db
from app.models import SystemAuditLog, User
from app.schemas import BackupInfo, SystemAuditOut
from app.security import (
    ADMIN_PORTAL_TOKEN_EXPIRE_MINUTES,
    create_admin_portal_token,
    is_admin_portal_passphrase_configured,
    require_admin,
    require_admin_portal_unlocked,
    set_admin_portal_passphrase_hash,
    verify_admin_portal_passphrase,
    verify_admin_portal_token,
    verify_password,
)
from app.seed_demo import clear_demonstration_data, seed_demonstration_data
from app.utils import log_system_audit

router = APIRouter(prefix="/api/admin", tags=["Administration & Backups"])

_PORTAL_AUTH_FAILURES: Dict[str, List[float]] = defaultdict(list)
_PORTAL_AUTH_WINDOW_SECONDS = 300
_PORTAL_AUTH_MAX_ATTEMPTS = 5


def _check_portal_rate_limit(key: str) -> None:
    now = time.time()
    recent = [t for t in _PORTAL_AUTH_FAILURES[key] if now - t < _PORTAL_AUTH_WINDOW_SECONDS]
    _PORTAL_AUTH_FAILURES[key] = recent
    if len(recent) >= _PORTAL_AUTH_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed admin portal passphrase attempts. Please wait 5 minutes before trying again.",
        )


def _record_portal_failure(key: str) -> None:
    now = time.time()
    recent = [t for t in _PORTAL_AUTH_FAILURES[key] if now - t < _PORTAL_AUTH_WINDOW_SECONDS]
    recent.append(now)
    _PORTAL_AUTH_FAILURES[key] = recent


def _clear_portal_failures(key: str) -> None:
    _PORTAL_AUTH_FAILURES.pop(key, None)


class AdminPortalPassphrasePayload(BaseModel):
    passphrase: str = Field(..., min_length=4, max_length=128)


class AdminPortalChangePassphrasePayload(BaseModel):
    current_passphrase: str = Field(..., min_length=1, max_length=128)
    new_passphrase: str = Field(..., min_length=4, max_length=128)


@router.get("/portal-auth/status")
def get_admin_portal_auth_status(
    admin: User = Depends(require_admin),
    x_admin_portal_token: Optional[str] = Header(default=None, alias="X-Admin-Portal-Token"),
):
    configured = is_admin_portal_passphrase_configured()
    payload = (
        verify_admin_portal_token(x_admin_portal_token, admin.id)
        if configured and x_admin_portal_token
        else None
    )
    expires_at = (
        datetime.fromtimestamp(payload["exp"], tz=timezone.utc).isoformat()
        if payload and "exp" in payload
        else None
    )
    return {
        "configured": configured,
        "unlocked": bool(payload) if configured else False,
        "expires_at": expires_at,
    }


@router.post("/portal-auth/setup")
def setup_admin_portal_passphrase(
    payload: AdminPortalPassphrasePayload,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if is_admin_portal_passphrase_configured():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Admin portal passphrase is already configured. Unlock and use change passphrase instead.",
        )
    if verify_password(payload.passphrase, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admin portal passphrase must be different from your account login password.",
        )
    set_admin_portal_passphrase_hash(payload.passphrase)
    token = create_admin_portal_token(admin.id)
    log_system_audit(
        db,
        user_id=admin.id,
        action="ADMIN_PORTAL_PASSPHRASE_SET",
        affected_record=f"admin_portal:{admin.id}",
        description=f"Admin {admin.email} configured the secondary admin portal passphrase.",
    )
    db.commit()
    return {
        "admin_portal_token": token,
        "expires_in_minutes": ADMIN_PORTAL_TOKEN_EXPIRE_MINUTES,
    }


@router.post("/portal-auth/verify")
def verify_admin_portal_unlock(
    payload: AdminPortalPassphrasePayload,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not is_admin_portal_passphrase_configured():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admin portal passphrase has not been configured yet.",
        )
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"{client_ip}:{admin.id}"
    _check_portal_rate_limit(rate_key)

    if not verify_admin_portal_passphrase(payload.passphrase):
        _record_portal_failure(rate_key)
        log_system_audit(
            db,
            user_id=admin.id,
            action="ADMIN_PORTAL_UNLOCK_FAILED",
            affected_record=f"admin_portal:{admin.id}",
            description=f"Failed secondary admin portal unlock attempt for {admin.email}.",
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin portal passphrase.",
        )

    _clear_portal_failures(rate_key)
    token = create_admin_portal_token(admin.id)
    log_system_audit(
        db,
        user_id=admin.id,
        action="ADMIN_PORTAL_UNLOCKED",
        affected_record=f"admin_portal:{admin.id}",
        description=f"Admin {admin.email} unlocked the secondary admin portal.",
    )
    db.commit()
    return {
        "admin_portal_token": token,
        "expires_in_minutes": ADMIN_PORTAL_TOKEN_EXPIRE_MINUTES,
    }


@router.post("/portal-auth/change")
def change_admin_portal_passphrase(
    payload: AdminPortalChangePassphrasePayload,
    admin: User = Depends(require_admin_portal_unlocked),
    db: Session = Depends(get_db),
):
    if not verify_admin_portal_passphrase(payload.current_passphrase):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current admin portal passphrase is incorrect.",
        )
    if verify_password(payload.new_passphrase, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New admin portal passphrase must be different from your account login password.",
        )
    if payload.new_passphrase == payload.current_passphrase:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New admin portal passphrase must be different from the current passphrase.",
        )
    set_admin_portal_passphrase_hash(payload.new_passphrase)
    token = create_admin_portal_token(admin.id)
    log_system_audit(
        db,
        user_id=admin.id,
        action="ADMIN_PORTAL_PASSPHRASE_CHANGED",
        affected_record=f"admin_portal:{admin.id}",
        description=f"Admin {admin.email} rotated the secondary admin portal passphrase.",
    )
    db.commit()
    return {
        "message": "Admin portal passphrase updated successfully.",
        "admin_portal_token": token,
        "expires_in_minutes": ADMIN_PORTAL_TOKEN_EXPIRE_MINUTES,
    }


@router.get("/audit-logs", response_model=List[SystemAuditOut])
def get_system_audit_logs(
    limit: int = Query(100, ge=1, le=500),
    user_id: Optional[int] = Query(None),
    _admin: User = Depends(require_admin_portal_unlocked),
    db: Session = Depends(get_db),
):
    query = db.query(SystemAuditLog).options(joinedload(SystemAuditLog.user))
    if user_id is not None:
        query = query.filter(SystemAuditLog.user_id == user_id)
    rows = query.order_by(SystemAuditLog.created_at.desc()).limit(limit).all()
    return [
        SystemAuditOut(
            id=r.id,
            user_id=r.user_id,
            user_name=r.user.full_name if r.user else "Public / System",
            action=r.action,
            affected_record=r.affected_record,
            description=r.description,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/settings")
def get_system_settings(_admin: User = Depends(require_admin_portal_unlocked)):
    return {
        "host": HOST,
        "port": PORT,
        "database_path": str(DB_PATH),
        "upload_directory": str(UPLOAD_DIR),
        "backup_directory": str(BACKUP_DIR),
        "max_upload_mb": MAX_UPLOAD_MB,
    }


@router.get("/backups", response_model=List[BackupInfo])
def list_backups(_admin: User = Depends(require_admin_portal_unlocked)):
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    items: List[BackupInfo] = []
    for p in sorted(BACKUP_DIR.glob("oceansense_backup_*.zip"), reverse=True):
        stat = p.stat()
        items.append(
            BackupInfo(
                filename=p.name,
                size_bytes=stat.st_size,
                created_at=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
            )
        )
    return items


@router.post("/backup", response_model=BackupInfo)
def create_backup(
    admin: User = Depends(require_admin_portal_unlocked),
    db: Session = Depends(get_db),
):
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_name = f"oceansense_backup_{stamp}.zip"
    backup_path = BACKUP_DIR / backup_name

    # Log before copying DB so the backup includes the audit entry
    log_system_audit(
        db,
        user_id=admin.id,
        action="BACKUP_CREATED",
        affected_record=f"backup:{backup_name}",
        description=f"Admin {admin.email} created local backup {backup_name}.",
    )
    db.commit()

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_db = Path(tmpdir) / "oceansense.db"
        src_conn = sqlite3.connect(str(DB_PATH))
        dst_conn = sqlite3.connect(str(tmp_db))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        with zipfile.ZipFile(backup_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(tmp_db, arcname="oceansense.db")
            if UPLOAD_DIR.exists():
                for file_path in UPLOAD_DIR.rglob("*"):
                    if file_path.is_file():
                        rel = file_path.relative_to(UPLOAD_DIR)
                        zf.write(file_path, arcname=str(Path("uploads") / rel))

    with zipfile.ZipFile(backup_path, "r") as zf:
        if zf.testzip() is not None:
            backup_path.unlink(missing_ok=True)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Created backup archive failed integrity verification.",
            )

    stat = backup_path.stat()
    return BackupInfo(
        filename=backup_name,
        size_bytes=stat.st_size,
        created_at=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
    )


@router.post("/restore")
def restore_backup(
    filename: str = Query(..., min_length=5, max_length=200),
    admin: User = Depends(require_admin_portal_unlocked),
    db: Session = Depends(get_db),
):
    safe_name = Path(filename).name
    backup_path = (BACKUP_DIR / safe_name).resolve()
    if not backup_path.exists() or BACKUP_DIR.resolve() not in backup_path.parents:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found.")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_root = Path(tmpdir).resolve()
        try:
            with zipfile.ZipFile(backup_path, "r") as zf:
                if zf.testzip() is not None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Invalid backup archive: corrupted zip entry.",
                    )
                if "oceansense.db" not in zf.namelist():
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Invalid backup archive: missing oceansense.db.",
                    )
                # Zip-slip path traversal validation
                for member in zf.infolist():
                    target = (tmp_root / member.filename).resolve()
                    if target != tmp_root and tmp_root not in target.parents:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Invalid backup archive: unsafe member path.",
                        )
                zf.extractall(tmp_root)
        except zipfile.BadZipFile:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid backup archive: not a valid zip file.",
            )

        restored_db = tmp_root / "oceansense.db"
        check_conn = sqlite3.connect(str(restored_db))
        try:
            row = check_conn.execute("PRAGMA integrity_check;").fetchone()
            if not row or str(row[0]).lower() != "ok":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Backup database failed SQLite integrity check.",
                )
        finally:
            check_conn.close()

        # Create automatic pre-restore safety backup before overwriting active DB
        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        pre_stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        pre_restore_name = f"pre_restore_{pre_stamp}.zip"
        pre_restore_path = BACKUP_DIR / pre_restore_name
        pre_tmp_db = tmp_root / "pre_restore_oceansense.db"
        if DB_PATH.exists():
            cur_src = sqlite3.connect(str(DB_PATH))
            cur_dst = sqlite3.connect(str(pre_tmp_db))
            try:
                cur_src.backup(cur_dst)
            finally:
                cur_dst.close()
                cur_src.close()
        with zipfile.ZipFile(pre_restore_path, "w", compression=zipfile.ZIP_DEFLATED) as pre_zf:
            if pre_tmp_db.exists():
                pre_zf.write(pre_tmp_db, arcname="oceansense.db")
            if UPLOAD_DIR.exists():
                for file_path in UPLOAD_DIR.rglob("*"):
                    if file_path.is_file():
                        rel = file_path.relative_to(UPLOAD_DIR)
                        pre_zf.write(file_path, arcname=str(Path("uploads") / rel))

        db.close()
        engine.dispose()

        src_conn = sqlite3.connect(str(restored_db))
        dst_conn = sqlite3.connect(str(DB_PATH))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        # Verify restored DB readability
        verify_conn = sqlite3.connect(str(DB_PATH))
        try:
            verify_conn.execute("SELECT COUNT(*) FROM sqlite_master;").fetchone()
        finally:
            verify_conn.close()

        # Restore uploads safely
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        for existing_file in UPLOAD_DIR.glob("*"):
            if existing_file.is_file():
                existing_file.unlink()
        restored_uploads = tmp_root / "uploads"
        if restored_uploads.exists():
            upload_root_resolved = UPLOAD_DIR.resolve()
            for file_path in restored_uploads.rglob("*"):
                if file_path.is_file():
                    rel = file_path.relative_to(restored_uploads)
                    target = (UPLOAD_DIR / rel).resolve()
                    if upload_root_resolved not in target.parents:
                        continue
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(file_path.read_bytes())

    audit_db = SessionLocal()
    try:
        log_system_audit(
            audit_db,
            user_id=admin.id,
            action="BACKUP_RESTORED",
            affected_record=f"backup:{safe_name}",
            description=(
                f"Admin {admin.email} restored backup {safe_name} "
                f"(pre-restore safety backup: {pre_restore_name})."
            ),
        )
        audit_db.commit()
    finally:
        audit_db.close()

    return {
        "message": f"Database and uploaded files restored from '{safe_name}'.",
        "restored_by": admin.email,
        "pre_restore_backup": pre_restore_name,
        "integrity_check": "ok",
    }


@router.post("/demo/seed")
def seed_demo(admin: User = Depends(require_admin_portal_unlocked), db: Session = Depends(get_db)):
    return seed_demonstration_data(db, actor_user_id=admin.id)


@router.delete("/demo/clear")
def clear_demo(admin: User = Depends(require_admin_portal_unlocked), db: Session = Depends(get_db)):
    return clear_demonstration_data(db, actor_user_id=admin.id)


class AdvisoryUpdate(BaseModel):
    active: bool
    severity: str = "warning"
    title: str = ""
    message: str = ""


@router.get("/advisory")
def get_advisory(_admin: User = Depends(require_admin_portal_unlocked)):
    return load_advisory()


@router.post("/advisory")
def update_advisory(
    payload: AdvisoryUpdate,
    admin: User = Depends(require_admin_portal_unlocked),
    db: Session = Depends(get_db),
):
    saved = save_advisory(
        active=payload.active,
        severity=payload.severity,
        title=payload.title,
        message=payload.message,
        updated_by=admin.full_name,
    )
    log_system_audit(
        db,
        user_id=admin.id,
        action="ADVISORY_UPDATED",
        affected_record="coastal_advisory",
        description=f"Admin {admin.email} {'published' if saved['active'] else 'cleared'} coastal advisory: {saved['title'] or '(none)'}",
    )
    db.commit()
    return saved


@router.get("/users/{user_id}/activity")
def get_user_activity(
    user_id: int,
    _admin: User = Depends(require_admin_portal_unlocked),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    logs = (
        db.query(SystemAuditLog)
        .filter(SystemAuditLog.user_id == user_id)
        .order_by(SystemAuditLog.created_at.desc())
        .limit(200)
        .all()
    )

    last_login_row = next((r for r in logs if r.action == "USER_LOGIN"), None)
    page_counts: Dict[str, dict] = {}
    for r in logs:
        if r.action == "PAGE_VIEW":
            page_name = (r.affected_record or "").replace("page:", "") or "/"
            if page_name not in page_counts:
                page_counts[page_name] = {
                    "page": page_name,
                    "count": 0,
                    "last_visited": r.created_at.isoformat(),
                }
            page_counts[page_name]["count"] += 1

    return {
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "account_status": user.account_status,
        },
        "last_login": last_login_row.created_at.isoformat() if last_login_row else None,
        "pages_visited": list(page_counts.values()),
        "timeline": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "user_name": user.full_name,
                "action": r.action,
                "affected_record": r.affected_record,
                "description": r.description,
                "created_at": r.created_at.isoformat(),
            }
            for r in logs
        ],
    }
