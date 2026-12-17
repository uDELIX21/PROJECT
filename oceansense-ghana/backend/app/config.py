import os
import secrets
from pathlib import Path

# Project root: .../oceansense_ghana
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


def _load_dotenv() -> None:
    env_path = PROJECT_ROOT / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv()


def _resolve_path(env_var: str, default_rel: str) -> Path:
    raw = os.environ.get(env_var, default_rel)
    p = Path(raw)
    if not p.is_absolute():
        p = PROJECT_ROOT / p
    return p.resolve()


DATA_DIR = (PROJECT_ROOT / "data").resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = _resolve_path("OCEANSENSE_DB_PATH", "data/oceansense.db")
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

UPLOAD_DIR = _resolve_path("OCEANSENSE_UPLOAD_DIR", "data/uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

BACKUP_DIR = _resolve_path("OCEANSENSE_BACKUP_DIR", "data/backups")
BACKUP_DIR.mkdir(parents=True, exist_ok=True)

FRONTEND_DIST_DIR = (PROJECT_ROOT / "frontend" / "dist").resolve()

HOST = os.environ.get("OCEANSENSE_HOST", "127.0.0.1")
PORT = int(os.environ.get("OCEANSENSE_PORT", "8000"))
TOKEN_EXPIRE_MINUTES = int(os.environ.get("OCEANSENSE_TOKEN_EXPIRE_MINUTES", "480"))
MAX_UPLOAD_MB = int(os.environ.get("OCEANSENSE_MAX_UPLOAD_MB", "5"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

ALLOWED_UPLOAD_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
ALLOWED_UPLOAD_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
}


def get_secret_key() -> str:
    env_key = os.environ.get("OCEANSENSE_SECRET_KEY", "").strip()
    if env_key and env_key != "change-this-to-a-long-random-secret-string-before-use":
        return env_key
    key_file = DATA_DIR / ".secret_key"
    if key_file.exists():
        stored = key_file.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    generated = secrets.token_urlsafe(48)
    key_file.write_text(generated, encoding="utf-8")
    return generated


SECRET_KEY = get_secret_key()

DEFAULT_ADMIN_PORTAL_PASSWORD = os.environ.get(
    "OCEANSENSE_ADMIN_PORTAL_PASSWORD", "202614"
).strip() or "202614"
