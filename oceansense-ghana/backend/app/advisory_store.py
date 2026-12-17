import json
from datetime import datetime, timezone
from typing import Any, Dict

from app.config import DATA_DIR

ADVISORY_FILE = DATA_DIR / "active_advisory.json"

DEFAULT_ADVISORY: Dict[str, Any] = {
    "active": False,
    "severity": "info",
    "title": "",
    "message": "",
    "updated_at": None,
    "updated_by": None,
}


def load_advisory() -> Dict[str, Any]:
    if not ADVISORY_FILE.exists():
        return dict(DEFAULT_ADVISORY)
    try:
        data = json.loads(ADVISORY_FILE.read_text(encoding="utf-8"))
        return {
            "active": bool(data.get("active", False)),
            "severity": data.get("severity", "info") if data.get("severity") in {"info", "warning", "critical"} else "info",
            "title": str(data.get("title", "")),
            "message": str(data.get("message", "")),
            "updated_at": data.get("updated_at"),
            "updated_by": data.get("updated_by"),
        }
    except Exception:
        return dict(DEFAULT_ADVISORY)


def save_advisory(
    *,
    active: bool,
    severity: str,
    title: str,
    message: str,
    updated_by: str,
) -> Dict[str, Any]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    clean_severity = severity if severity in {"info", "warning", "critical"} else "info"
    payload: Dict[str, Any] = {
        "active": bool(active),
        "severity": clean_severity,
        "title": title.strip()[:160],
        "message": message.strip()[:600],
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": updated_by,
    }
    ADVISORY_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
