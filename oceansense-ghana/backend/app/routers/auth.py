from collections import defaultdict
import time
from typing import Dict, List
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import ChangePasswordRequest, LoginRequest, RegisterRequest, TokenResponse, UserCreate, UserOut, UserUpdate
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_admin,
    verify_password,
)
from app.utils import log_system_audit

router = APIRouter(prefix="/api", tags=["Authentication & Users"])

_LOGIN_FAILURES: Dict[str, List[float]] = defaultdict(list)
_LOGIN_WINDOW_SECONDS = 300
_LOGIN_MAX_ATTEMPTS = 10


def _check_login_rate_limit(key: str) -> None:
    now = time.time()
    recent = [t for t in _LOGIN_FAILURES[key] if now - t < _LOGIN_WINDOW_SECONDS]
    _LOGIN_FAILURES[key] = recent
    if len(recent) >= _LOGIN_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed sign-in attempts. Please wait a few minutes before trying again.",
        )


def _record_login_failure(key: str) -> None:
    now = time.time()
    recent = [t for t in _LOGIN_FAILURES[key] if now - t < _LOGIN_WINDOW_SECONDS]
    recent.append(now)
    _LOGIN_FAILURES[key] = recent


def _clear_login_failures(key: str) -> None:
    _LOGIN_FAILURES.pop(key, None)


@router.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_public_user(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email,
        password_hash=hash_password(payload.password),
        role="public",
        account_status="active",
    )
    db.add(user)
    db.flush()
    token = create_access_token(user_id=user.id, role=user.role)
    log_system_audit(
        db,
        user_id=user.id,
        action="USER_REGISTERED",
        affected_record=f"user:{user.id}",
        description=f"Community member {user.email} registered a public account.",
    )
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=token, user=UserOut.from_orm(user))


@router.post("/auth/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    log_system_audit(
        db,
        user_id=current_user.id,
        action="USER_PASSWORD_CHANGED",
        affected_record=f"user:{current_user.id}",
        description=f"User {current_user.email} updated their password.",
    )
    db.commit()
    return {"message": "Password updated successfully."}


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"{client_ip}:{email}"
    _check_login_rate_limit(rate_key)
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        _record_login_failure(rate_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    _clear_login_failures(rate_key)
    if user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is currently suspended. Contact an administrator.",
        )
    token = create_access_token(user_id=user.id, role=user.role)
    log_system_audit(
        db,
        user_id=user.id,
        action="USER_LOGIN",
        affected_record=f"user:{user.id}",
        description=f"User {user.email} ({user.role}) signed in.",
    )
    db.commit()
    return TokenResponse(access_token=token, user=UserOut.from_orm(user))


@router.post("/auth/logout")
def logout(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    log_system_audit(
        db,
        user_id=current_user.id,
        action="USER_LOGOUT",
        affected_record=f"user:{current_user.id}",
        description=f"User {current_user.email} signed out.",
    )
    db.commit()
    return {"message": "Signed out successfully."}


@router.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/users", response_model=List[UserOut])
def list_users(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.created_at.desc()).all()


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        account_status="active",
    )
    db.add(user)
    db.flush()
    log_system_audit(
        db,
        user_id=admin.id,
        action="USER_CREATED",
        affected_record=f"user:{user.id}",
        description=f"Admin {admin.email} created {user.role} account for {user.email}.",
    )
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.id == admin.id and payload.account_status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot suspend your own active administrator account.",
        )
    if user.id == admin.id and payload.role == "researcher":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot demote your own administrator account.",
        )

    changes = []
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
        changes.append("full_name")
    if payload.role is not None and payload.role != user.role:
        user.role = payload.role
        changes.append(f"role->{payload.role}")
    if payload.account_status is not None and payload.account_status != user.account_status:
        user.account_status = payload.account_status
        changes.append(f"status->{payload.account_status}")
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
        changes.append("password_reset")

    log_system_audit(
        db,
        user_id=admin.id,
        action="USER_UPDATED",
        affected_record=f"user:{user.id}",
        description=f"Admin {admin.email} updated {user.email}: {', '.join(changes) or 'no changes'}.",
    )
    db.commit()
    db.refresh(user)
    return user


class PageViewRequest(BaseModel):
    page: str = Field(..., min_length=1, max_length=64)
    path: str = Field(default="/", max_length=128)


@router.post("/activity/page-view")
def record_page_view(
    payload: PageViewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    log_system_audit(
        db,
        user_id=current_user.id,
        action="PAGE_VIEW",
        affected_record=f"page:{payload.path}",
        description=f"User {current_user.email} visited {payload.page} ({payload.path}).",
    )
    db.commit()
    return {"status": "ok"}
