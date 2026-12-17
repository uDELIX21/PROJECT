import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.config import (
    ALLOWED_UPLOAD_EXTENSIONS,
    ALLOWED_UPLOAD_MIME_TYPES,
    MAX_UPLOAD_BYTES,
    MAX_UPLOAD_MB,
    UPLOAD_DIR,
)
from app.database import get_db
from app.models import IncidentAttachment, IncidentReport, SystemAuditLog, User
from app.schemas import (
    INCIDENT_CATEGORIES,
    IncidentAdminOut,
    IncidentHistoryItem,
    IncidentHistoryResponse,
    IncidentPublicOut,
    IncidentReviewUpdate,
    IncidentSubmitResponse,
)
from app.security import require_researcher_or_admin
from app.utils import generate_reference_number, log_system_audit

router = APIRouter(prefix="/api/incidents", tags=["Incident Reporting"])


def _detect_allowed_file_type(data: bytes) -> Optional[str]:
    """Verify actual file signature (magic bytes) rather than trusting browser MIME/filename."""
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data.startswith(b"%PDF-"):
        return ".pdf"
    return None

# Simple in-memory anti-spam cooldown per client IP (max 10 submissions per 10 minutes)
_SUBMISSION_LOG: Dict[str, List[float]] = {}


def _check_rate_limit(client_ip: str) -> None:
    now = time.time()
    window = 600.0
    timestamps = [t for t in _SUBMISSION_LOG.get(client_ip, []) if now - t < window]
    if len(timestamps) >= 10:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incident reports submitted recently. Please wait a few minutes before submitting again.",
        )
    timestamps.append(now)
    _SUBMISSION_LOG[client_ip] = timestamps


def _to_admin_out(inc: IncidentReport) -> IncidentAdminOut:
    return IncidentAdminOut(
        id=inc.id,
        reference_number=inc.reference_number,
        title=inc.title,
        category=inc.category,
        description=inc.description,
        location_description=inc.location_description,
        latitude=inc.latitude,
        longitude=inc.longitude,
        incident_date=inc.incident_date,
        status=inc.status,
        linked_parent_ref=inc.linked_parent_ref,
        is_demonstration=inc.is_demonstration,
        attachments=inc.attachments,
        created_at=inc.created_at,
        updated_at=inc.updated_at,
        contact_information=inc.contact_information,
        reviewer_id=inc.reviewer_id,
        reviewer_name=inc.reviewer.full_name if inc.reviewer else None,
        internal_notes=inc.internal_notes,
    )


@router.get("/public", response_model=List[IncidentPublicOut])
def list_public_incidents(
    limit: int = 20,
    db: Session = Depends(get_db),
):
    rows = (
        db.query(IncidentReport)
        .options(joinedload(IncidentReport.attachments))
        .filter(IncidentReport.status != "rejected")
        .order_by(IncidentReport.created_at.desc())
        .limit(min(limit, 100))
        .all()
    )
    return [IncidentPublicOut.from_orm(r) for r in rows]


@router.get("/track/{reference_number}", response_model=IncidentPublicOut)
def track_incident(reference_number: str, db: Session = Depends(get_db)):
    ref = reference_number.strip().upper()
    inc = (
        db.query(IncidentReport)
        .options(joinedload(IncidentReport.attachments))
        .filter(IncidentReport.reference_number == ref)
        .first()
    )
    if not inc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No incident report found with reference number '{ref}'.",
        )
    return IncidentPublicOut.from_orm(inc)




@router.get("/{reference_number}/history", response_model=IncidentHistoryResponse)
def get_incident_history(reference_number: str, db: Session = Depends(get_db)):
    ref = reference_number.strip().upper()
    inc = db.query(IncidentReport).filter(IncidentReport.reference_number == ref).first()
    if not inc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No incident report found with reference number '{ref}'.",
        )

    child_rows = (
        db.query(IncidentReport.reference_number)
        .filter(IncidentReport.linked_parent_ref == ref)
        .order_by(IncidentReport.created_at.asc())
        .all()
    )
    linked_duplicates = [r[0] for r in child_rows]

    logs = (
        db.query(SystemAuditLog)
        .options(joinedload(SystemAuditLog.user))
        .filter(SystemAuditLog.affected_record == f"incident:{ref}")
        .order_by(SystemAuditLog.created_at.asc())
        .all()
    )

    timeline: List[IncidentHistoryItem] = []
    for log in logs:
        actor_role = log.user.role if log.user else "public"
        desc = log.description or ""
        if log.user and log.user.email and log.user.email in desc:
            desc = desc.replace(log.user.email, f"OceanSense {actor_role}")
        timeline.append(
            IncidentHistoryItem(
                id=log.id,
                action=log.action,
                summary=desc,
                actor_role=actor_role,
                timestamp=log.created_at,
            )
        )

    if not timeline:
        timeline.append(
            IncidentHistoryItem(
                id=0,
                action="INCIDENT_SUBMITTED",
                summary=f"Incident report {ref} recorded with status '{inc.status}'.",
                actor_role="public",
                timestamp=inc.created_at,
            )
        )

    return IncidentHistoryResponse(
        reference_number=ref,
        linked_parent_ref=inc.linked_parent_ref,
        linked_duplicates=linked_duplicates,
        timeline=timeline,
    )


@router.post("", response_model=IncidentSubmitResponse, status_code=status.HTTP_201_CREATED)
async def submit_incident_report(
    request: Request,
    title: str = Form(..., min_length=4, max_length=200),
    category: str = Form(...),
    description: str = Form(..., min_length=10, max_length=5000),
    location_description: str = Form(..., min_length=3, max_length=255),
    incident_date: str = Form(...),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    contact_information: Optional[str] = Form(None),
    website: Optional[str] = Form(None),  # Anti-spam honeypot field
    evidence: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    if website and website.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid form submission.")

    client_ip = request.client.host if request.client else "local"
    _check_rate_limit(client_ip)

    if category not in INCIDENT_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid incident category. Must be one of: {', '.join(INCIDENT_CATEGORIES)}",
        )

    if latitude is not None and not (-90.0 <= latitude <= 90.0):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Latitude must be between -90 and 90.")
    if longitude is not None and not (-180.0 <= longitude <= 180.0):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Longitude must be between -180 and 180.")

    try:
        parsed_date = datetime.fromisoformat(incident_date.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid incident date format. Use ISO 8601 format (YYYY-MM-DDTHH:MM).",
        )

    # Validate uploaded evidence before creating DB record
    file_bytes: Optional[bytes] = None
    safe_stored_name: Optional[str] = None
    orig_filename: Optional[str] = None
    content_type: Optional[str] = None

    if evidence and evidence.filename:
        orig_filename = Path(evidence.filename).name
        ext = Path(orig_filename).suffix.lower()
        content_type = (evidence.content_type or "").lower()

        if ext not in ALLOWED_UPLOAD_EXTENSIONS or (
            content_type and content_type not in ALLOWED_UPLOAD_MIME_TYPES
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unsupported file type. Allowed formats: JPG, PNG, WEBP, PDF.",
            )

        chunks = []
        total_bytes = 0
        while True:
            chunk = await evidence.read(65536)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"Uploaded file exceeds maximum allowed size of {MAX_UPLOAD_MB} MB.",
                )
            chunks.append(chunk)
        file_bytes = b"".join(chunks)
        if len(file_bytes) == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Uploaded file is empty.",
            )
        detected_ext = _detect_allowed_file_type(file_bytes)
        expected_group = ".jpg" if ext in (".jpg", ".jpeg") else ext
        if detected_ext is None or detected_ext != expected_group:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Uploaded file content does not match an allowed image (JPG, PNG, WEBP) or PDF signature.",
            )
        safe_stored_name = f"{uuid.uuid4().hex}{ext}"

    # Duplicate-report check (same category and similar location in last 48 hours)
    cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
    loc_clean = location_description.strip()
    similar = (
        db.query(IncidentReport)
        .filter(
            IncidentReport.category == category,
            IncidentReport.created_at >= cutoff,
            IncidentReport.location_description.ilike(f"%{loc_clean[:25]}%"),
        )
        .first()
    )
    duplicate_warning = None
    if similar:
        duplicate_warning = (
            f"Note: A similar '{category}' report ({similar.reference_number}) was already submitted "
            f"for '{similar.location_description}' within the last 48 hours. Your report has still been saved."
        )

    ref_num = generate_reference_number()
    while db.query(IncidentReport).filter(IncidentReport.reference_number == ref_num).first():
        ref_num = generate_reference_number()

    incident = IncidentReport(
        reference_number=ref_num,
        title=title.strip(),
        category=category,
        description=description.strip(),
        location_description=loc_clean,
        latitude=latitude,
        longitude=longitude,
        incident_date=parsed_date,
        contact_information=contact_information.strip() if contact_information and contact_information.strip() else None,
        status="submitted",
        is_demonstration=False,
    )
    db.add(incident)
    db.flush()

    if file_bytes is not None and safe_stored_name is not None and orig_filename is not None:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        dest_path = UPLOAD_DIR / safe_stored_name
        dest_path.write_bytes(file_bytes)
        attachment = IncidentAttachment(
            incident_id=incident.id,
            stored_filename=safe_stored_name,
            original_filename=orig_filename,
            file_type=content_type or "application/octet-stream",
            file_size_bytes=len(file_bytes),
        )
        db.add(attachment)

    log_system_audit(
        db,
        user_id=None,
        action="INCIDENT_SUBMITTED",
        affected_record=f"incident:{ref_num}",
        description=f"Public incident report '{incident.title}' ({category}) submitted with reference {ref_num}.",
    )
    db.commit()
    db.refresh(incident)

    return IncidentSubmitResponse(
        reference_number=incident.reference_number,
        status=incident.status,
        duplicate_warning=duplicate_warning,
        incident=IncidentPublicOut.from_orm(incident),
    )


@router.get("", response_model=List[IncidentAdminOut])
def list_all_incidents_staff(
    status_filter: Optional[str] = None,
    category: Optional[str] = None,
    _user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    q = db.query(IncidentReport).options(
        joinedload(IncidentReport.attachments),
        joinedload(IncidentReport.reviewer),
    )
    if status_filter:
        q = q.filter(IncidentReport.status == status_filter)
    if category:
        q = q.filter(IncidentReport.category == category)
    rows = q.order_by(IncidentReport.created_at.desc()).all()
    return [_to_admin_out(r) for r in rows]


@router.patch("/{incident_id}/review", response_model=IncidentAdminOut)
def review_incident(
    incident_id: int,
    payload: IncidentReviewUpdate,
    user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    inc = (
        db.query(IncidentReport)
        .options(joinedload(IncidentReport.attachments), joinedload(IncidentReport.reviewer))
        .filter(IncidentReport.id == incident_id)
        .first()
    )
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident report not found.")

    old_status = inc.status
    old_parent = inc.linked_parent_ref
    inc.status = payload.status
    inc.reviewer_id = user.id
    if payload.internal_notes is not None:
        inc.internal_notes = payload.internal_notes.strip()

    if payload.linked_parent_ref is not None:
        cleaned_parent = payload.linked_parent_ref.strip().upper()
        if cleaned_parent == "":
            inc.linked_parent_ref = None
        else:
            if cleaned_parent == inc.reference_number:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="An incident cannot be linked to itself as a duplicate.",
                )
            parent_inc = (
                db.query(IncidentReport)
                .filter(IncidentReport.reference_number == cleaned_parent)
                .first()
            )
            if not parent_inc:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Primary incident '{cleaned_parent}' not found.",
                )
            inc.linked_parent_ref = cleaned_parent

    log_system_audit(
        db,
        user_id=user.id,
        action="INCIDENT_REVIEWED",
        affected_record=f"incident:{inc.reference_number}",
        description=f"{user.email} updated incident {inc.reference_number} status from {old_status} to {payload.status}.",
    )
    if inc.linked_parent_ref != old_parent:
        if inc.linked_parent_ref:
            log_system_audit(
                db,
                user_id=user.id,
                action="INCIDENT_LINKED",
                affected_record=f"incident:{inc.reference_number}",
                description=f"{user.email} linked duplicate report {inc.reference_number} to primary incident {inc.linked_parent_ref}.",
            )
        else:
            log_system_audit(
                db,
                user_id=user.id,
                action="INCIDENT_UNLINKED",
                affected_record=f"incident:{inc.reference_number}",
                description=f"{user.email} removed duplicate link from {inc.reference_number} (was {old_parent}).",
            )
    db.commit()
    db.refresh(inc)
    return _to_admin_out(inc)


@router.get("/attachments/{attachment_id}")
def download_attachment(
    attachment_id: int,
    _user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    att = db.query(IncidentAttachment).filter(IncidentAttachment.id == attachment_id).first()
    if not att:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found.")

    file_path = (UPLOAD_DIR / att.stored_filename).resolve()
    if not file_path.exists() or UPLOAD_DIR.resolve() not in file_path.parents:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file not found on disk.")

    return FileResponse(
        path=str(file_path),
        media_type=att.file_type,
        filename=att.original_filename,
        headers={"X-Content-Type-Options": "nosniff"},
    )
