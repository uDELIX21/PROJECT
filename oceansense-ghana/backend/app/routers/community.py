from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CommunityHelpfulVote, CommunityMessage, User
from app.security import get_current_user, get_optional_user, require_researcher_or_admin

router = APIRouter(prefix="/api/community", tags=["Community"])

ALLOWED_TOPICS = {"General", "Field Sightings", "Water Quality", "Coastal Cleanup"}





class CommunityMessageCreate(BaseModel):
    topic: str = Field(default="General")
    body: str = Field(..., min_length=1, max_length=1000)
    reply_to_id: Optional[int] = None
    linked_ref: Optional[str] = Field(default=None, max_length=120)


class CommunityMessageOut(BaseModel):
    id: int
    user_id: Optional[int]
    author_name: str
    author_role: str
    topic: str
    reply_to_id: Optional[int]
    reply_to_author: Optional[str]
    linked_ref: Optional[str]
    is_pinned: bool
    helpful_count: int
    liked_by_me: bool = False
    body: str
    created_at: datetime


class ParticipantOut(BaseModel):
    id: int
    full_name: str
    role: str


def _serialize_message(m: CommunityMessage, liked_ids: set[int]) -> CommunityMessageOut:
    return CommunityMessageOut(
        id=m.id,
        user_id=m.user_id,
        author_name=m.author_name,
        author_role=m.author_role,
        topic=m.topic,
        reply_to_id=m.reply_to_id,
        reply_to_author=m.reply_to_author,
        linked_ref=m.linked_ref,
        is_pinned=bool(m.is_pinned),
        helpful_count=int(m.helpful_count or 0),
        liked_by_me=m.id in liked_ids,
        body=m.body,
        created_at=m.created_at,
    )


@router.get("/messages", response_model=List[CommunityMessageOut])
def list_messages(
    topic: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=200),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    query = db.query(CommunityMessage)
    if topic and topic in ALLOWED_TOPICS:
        query = query.filter(CommunityMessage.topic == topic)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                CommunityMessage.body.ilike(term),
                CommunityMessage.author_name.ilike(term),
                CommunityMessage.linked_ref.ilike(term),
            )
        )
    rows = query.order_by(CommunityMessage.created_at.desc(), CommunityMessage.id.desc()).limit(limit).all()
    rows.reverse()

    liked_ids: set[int] = set()
    if current_user and rows:
        msg_ids = [r.id for r in rows]
        votes = (
            db.query(CommunityHelpfulVote.message_id)
            .filter(
                CommunityHelpfulVote.user_id == current_user.id,
                CommunityHelpfulVote.message_id.in_(msg_ids),
            )
            .all()
        )
        liked_ids = {v[0] for v in votes}

    return [_serialize_message(r, liked_ids) for r in rows]


@router.get("/unread-count")
def get_unread_count(
    since_id: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    latest = db.query(CommunityMessage.id).order_by(CommunityMessage.id.desc()).first()
    latest_id = latest[0] if latest else 0
    unread = (
        db.query(CommunityMessage)
        .filter(CommunityMessage.id > since_id)
        .count()
    )
    return {"unread_count": unread, "latest_id": latest_id}


@router.get("/participants", response_model=List[ParticipantOut])
def list_participants(db: Session = Depends(get_db)):
    users = (
        db.query(User)
        .filter(
            User.account_status == "active",
            ~User.email.ilike("%.test"),
            ~User.full_name.ilike("Test %"),
        )
        .order_by(User.full_name.asc())
        .all()
    )
    return [ParticipantOut(id=u.id, full_name=u.full_name, role=u.role) for u in users]


@router.post("/messages", response_model=CommunityMessageOut, status_code=status.HTTP_201_CREATED)
def post_message(
    payload: CommunityMessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_body = payload.body.strip()
    if not clean_body:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Message cannot be empty.")

    clean_topic = payload.topic.strip() if payload.topic else "General"
    if clean_topic not in ALLOWED_TOPICS:
        clean_topic = "General"

    reply_author: Optional[str] = None
    reply_id: Optional[int] = None
    if payload.reply_to_id is not None:
        parent = db.query(CommunityMessage).filter(CommunityMessage.id == payload.reply_to_id).first()
        if parent:
            reply_id = parent.id
            reply_author = parent.author_name

    clean_ref = payload.linked_ref.strip()[:120] if payload.linked_ref and payload.linked_ref.strip() else None

    msg = CommunityMessage(
        user_id=current_user.id,
        author_name=current_user.full_name,
        author_role=current_user.role,
        topic=clean_topic,
        reply_to_id=reply_id,
        reply_to_author=reply_author,
        linked_ref=clean_ref,
        is_pinned=False,
        helpful_count=0,
        body=clean_body,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return _serialize_message(msg, set())


@router.post("/messages/{message_id}/pin", response_model=CommunityMessageOut)
def toggle_pin_message(
    message_id: int,
    staff_user: User = Depends(require_researcher_or_admin),
    db: Session = Depends(get_db),
):
    msg = db.query(CommunityMessage).filter(CommunityMessage.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    msg.is_pinned = not bool(msg.is_pinned)
    db.commit()
    db.refresh(msg)
    liked = (
        db.query(CommunityHelpfulVote)
        .filter(CommunityHelpfulVote.message_id == msg.id, CommunityHelpfulVote.user_id == staff_user.id)
        .first()
        is not None
    )
    return _serialize_message(msg, {msg.id} if liked else set())


@router.post("/messages/{message_id}/helpful", response_model=CommunityMessageOut)
def toggle_helpful(
    message_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    msg = db.query(CommunityMessage).filter(CommunityMessage.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")

    existing = (
        db.query(CommunityHelpfulVote)
        .filter(
            CommunityHelpfulVote.message_id == msg.id,
            CommunityHelpfulVote.user_id == current_user.id,
        )
        .first()
    )
    if existing:
        db.delete(existing)
        msg.helpful_count = max(0, int(msg.helpful_count or 0) - 1)
        liked = False
    else:
        db.add(CommunityHelpfulVote(message_id=msg.id, user_id=current_user.id))
        msg.helpful_count = int(msg.helpful_count or 0) + 1
        liked = True

    db.commit()
    db.refresh(msg)
    return _serialize_message(msg, {msg.id} if liked else set())


@router.delete("/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_message(
    message_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    msg = db.query(CommunityMessage).filter(CommunityMessage.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    if msg.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own messages.",
        )
    db.delete(msg)
    db.commit()
    return None
