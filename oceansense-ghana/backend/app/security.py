from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import secrets
from typing import Optional
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import DATA_DIR, DEFAULT_ADMIN_PORTAL_PASSWORD, SECRET_KEY, TOKEN_EXPIRE_MINUTES
from app.database import get_db
from app.models import User

ALGORITHM = "HS256"
ADMIN_PORTAL_TOKEN_EXPIRE_MINUTES = 60
ph = PasswordHasher()
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return ph.verify(password_hash, plain_password)
    except VerifyMismatchError:
        return False


def create_access_token(user_id: int, role: str, expires_delta: Optional[timedelta] = None) -> str:
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=TOKEN_EXPIRE_MINUTES))
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": now,
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def admin_portal_passphrase_file() -> Path:
    return DATA_DIR / ".admin_portal_passphrase.hash"


def is_admin_portal_passphrase_configured() -> bool:
    return True


def set_admin_portal_passphrase_hash(plain_passphrase: str) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    admin_portal_passphrase_file().write_text(hash_password(plain_passphrase), encoding="utf-8")


def verify_admin_portal_passphrase(plain_passphrase: str) -> bool:
    pass_file = admin_portal_passphrase_file()
    if pass_file.exists():
        stored = pass_file.read_text(encoding="utf-8").strip()
        if stored:
            return verify_password(plain_passphrase, stored)
    return secrets.compare_digest(plain_passphrase, DEFAULT_ADMIN_PORTAL_PASSWORD)


def create_admin_portal_token(user_id: int, expires_delta: Optional[timedelta] = None) -> str:
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=ADMIN_PORTAL_TOKEN_EXPIRE_MINUTES))
    payload = {
        "sub": str(user_id),
        "scope": "admin_portal",
        "iat": now,
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def verify_admin_portal_token(token: str, expected_user_id: int) -> Optional[dict]:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.InvalidTokenError:
        return None
    if payload.get("scope") != "admin_portal":
        return None
    try:
        if int(payload.get("sub", 0)) != expected_user_id:
            return None
    except (TypeError, ValueError):
        return None
    return payload


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    payload = decode_access_token(credentials.credentials)
    user_id = int(payload.get("sub", 0))
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    if user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Contact an administrator.",
        )
    return user


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not credentials or not credentials.credentials:
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload.get("sub", 0))
        user = db.query(User).filter(User.id == user_id, User.account_status == "active").first()
        return user
    except HTTPException:
        return None


def require_researcher_or_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role not in ("researcher", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Researcher or administrator privileges required.",
        )
    return current_user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return current_user


def require_admin_portal_unlocked(
    admin: User = Depends(require_admin),
    x_admin_portal_token: Optional[str] = Header(default=None, alias="X-Admin-Portal-Token"),
) -> User:
    if is_admin_portal_passphrase_configured():
        if not x_admin_portal_token or not verify_admin_portal_token(x_admin_portal_token, admin.id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin portal secondary authentication required.",
            )
    return admin
