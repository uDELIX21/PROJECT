import json
import os
import re
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    AlertEvent,
    IncidentReport,
    EnvironmentalObservation,
    MonitoringLocation,
    ResearchDocument,
    User,
)
from app.research_seed import delete_research_fts_doc, search_research_docs, sync_research_fts_doc
from app.security import get_optional_user, require_admin
from app.utils import log_system_audit

router = APIRouter(prefix="/api/assistant", tags=["OceanSense AI Assistant"])


class AssistantQuery(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    history: List[Dict[str, str]] = Field(default_factory=list, max_items=10)


class AssistantResponse(BaseModel):
    answer: str
    mode: str  # "hybrid_gemini" | "hybrid_ollama" | "offline_grounded"
    in_scope: bool
    sources: List[str] = Field(default_factory=list)
    suggestions: List[str] = Field(default_factory=list)


class ResearchDocCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    source_attribution: str = Field(..., min_length=2, max_length=255)
    topic: str = Field(default="Marine Research", min_length=2, max_length=100)
    year_range: str = Field(default="1975–2025", min_length=2, max_length=64)
    content: str = Field(..., min_length=20, max_length=30000)


class ResearchDocOut(BaseModel):
    id: int
    title: str
    source_attribution: str
    topic: str
    year_range: str
    excerpt: str
    is_seeded: bool
    created_at: str


# ---------------------------------------------------------------------------
# Curated Ghana Marine, Ocean Body & Organism Knowledge Base
# ---------------------------------------------------------------------------

MARINE_KNOWLEDGE_BASE: List[Dict[str, Any]] = [
    {
        "id": "gulf_of_guinea",
        "title": "Gulf of Guinea & Ghana Coastal Waters",
        "keywords": [
            "gulf of guinea", "atlantic", "ghana coast", "ocean body", "ocean bodies",
            "upwelling", "guinea current", "takoradi", "tema", "cape coast", "elmina", "accra",
        ],
        "summary": (
            "Ghana's ~550 km coastline borders the northern Gulf of Guinea in the tropical eastern Atlantic. "
            "Surface waters are driven by the eastward Guinea Current and experience two seasonal coastal upwelling "
            "events: a major upwelling (July–September) and a minor upwelling (December–February), when cooler "
            "(~20–24 °C), nutrient-rich, slightly lower-pH deep water rises to the shelf."
        ),
    },
    {
        "id": "volta_estuary",
        "title": "Volta Estuary (Ada Foah) & Brackish Lagoons",
        "keywords": [
            "volta", "ada", "estuary", "estuaries", "lagoon", "lagoons", "keta", "sakumo",
            "densu", "pra", "ankobra", "brackish", "freshwater", "salinity",
        ],
        "summary": (
            "Ghana's coastal estuaries and lagoons—including the Volta Estuary (Ada Foah), Keta Lagoon, Sakumo Lagoon, "
            "Densu Delta, and Pra/Ankobra estuaries—mix freshwater river outflow with Atlantic tides. Salinity swings "
            "widely (typically 5–35 PSU depending on season and tidal state), making these habitats critical nurseries "
            "for juvenile fish, crabs, oysters, and migratory shorebirds."
        ),
    },
    {
        "id": "sardinella_fisheries",
        "title": "Sardinella & Pelagic Fish (Eban, Anchovy, Tuna)",
        "keywords": [
            "sardinella", "fish", "fishes", "fisheries", "anchovy", "tuna", "mackerel",
            "pelagic", "eban", "herring", "tilapia", "organism", "organisms", "species", "marine life",
        ],
        "summary": (
            "Round and flat sardinella (Sardinella aurita and S. maderensis, locally 'eban'), European anchovy, "
            "chub mackerel, and yellowfin/skipjack tuna anchor Ghana's marine fisheries. Sardinella spawning and "
            "catch abundance depend heavily on the July–September coastal upwelling. Sustained warming (>32 °C) or "
            "coastal hypoxia (<4.0 mg/L dissolved oxygen) pushes pelagic schools offshore and stresses juveniles."
        ),
    },
    {
        "id": "calcifiers_oysters",
        "title": "Oysters, Mussels, Corals & Calcifying Organisms",
        "keywords": [
            "oyster", "oysters", "mussel", "mussels", "shellfish", "bivalve", "bivalves",
            "crab", "crabs", "shrimp", "lobster", "coral", "corals", "plankton", "coccolithophore",
            "foraminifera", "pteropod", "calcifier", "calcifiers", "shell", "shells", "aragonite",
        ],
        "summary": (
            "West African mangrove oysters (Crassostrea tulipa), mussels, crustaceans, and calcifying plankton "
            "(pteropods, foraminifera, coccolithophores) build calcium carbonate shells or skeletons. When ocean "
            "acidification lowers seawater pH (toward or below 7.80 on the Total scale) and reduces aragonite "
            "saturation (Ω_arag), shell formation slows and larval survival drops."
        ),
    },
    {
        "id": "sea_turtles_mammals",
        "title": "Sea Turtles & Marine Megafauna in Ghana",
        "keywords": [
            "turtle", "turtles", "olive ridley", "leatherback", "green turtle",
            "dolphin", "dolphins", "whale", "whales", "manatee", "megafauna",
        ],
        "summary": (
            "Ghana's sandy beaches—especially around Ada, Keta, Prampram, and the Western Region—host nesting "
            "Olive Ridley, Green, and Leatherback sea turtles, while coastal waters support Atlantic humpback "
            "dolphins, bottlenose dolphins, and migrating humpback whales. Plastic debris, oil/tar-ball incidents, "
            "and nearshore habitat disturbance are key threats tracked via OceanSense incident reports."
        ),
    },
    {
        "id": "mangroves_seagrass",
        "title": "Mangroves & Coastal Wetlands",
        "keywords": [
            "mangrove", "mangroves", "rhizophora", "avicennia", "wetland", "wetlands",
            "seagrass", "algae", "sargassum", "seaweed", "kelp", "blue carbon",
        ],
        "summary": (
            "Red mangroves (Rhizophora racemosa) and white/black mangroves along Ghana's lagoons and estuaries "
            "stabilize shorelines, sequester 'blue carbon', filter land runoff, and shelter juvenile shrimp, crabs, "
            "and reef/estuarine fish. Periodic Sargassum seaweed inflows can also wash ashore and deplete dissolved "
            "oxygen as mats decompose."
        ),
    },
    {
        "id": "ocean_acidification",
        "title": "Ocean Acidification & Screening Thresholds",
        "keywords": [
            "ph", "acidification", "carbonate", "co2", "carbon dioxide", "alkalinity",
            "dissolved oxygen", "hypoxia", "oxygen", "temperature", "warming", "threshold", "thresholds",
        ],
        "summary": (
            "OceanSense Ghana screens coastal seawater against standard operational bounds: pH 7.80–8.40 (Total scale), "
            "temperature 18.0–32.0 °C, salinity 30.0–38.0 PSU, and dissolved oxygen >= 4.00 mg/L (values below 4.0 mg/L "
            "indicate hypoxic stress for most fish and invertebrates). As the ocean absorbs excess atmospheric CO2, "
            "hydrogen ion concentration increases and carbonate ions decline."
        ),
    },
]

DOMAIN_KEYWORDS = {
    "ocean", "oceans", "sea", "seawater", "marine", "coast", "coastal", "water", "waters",
    "estuary", "estuaries", "lagoon", "lagoons", "gulf", "guinea", "atlantic", "upwelling",
    "ph", "acidification", "salinity", "oxygen", "hypoxia", "temperature", "temp", "do",
    "carbonate", "alkalinity", "aragonite", "chlorophyll", "turbidity", "sensor", "sonde",
    "station", "stations", "monitoring", "observation", "observations", "alert", "alerts",
    "incident", "incidents", "spill", "oil", "plastic", "sargassum", "algae", "bloom",
    "fish", "fishes", "sardinella", "tuna", "anchovy", "tilapia", "oyster", "oysters",
    "mussel", "crab", "shrimp", "coral", "plankton", "turtle", "turtles", "dolphin", "whale",
    "mangrove", "mangroves", "organism", "organisms", "species", "ecosystem", "habitat",
    "oceansense", "tema", "takoradi", "cape coast", "elmina", "volta", "ada", "keta",
    "sakumo", "densu", "pra", "accra", "winneba", "axim", "sdg", "14", "reading", "readings",
    "data", "latest", "status", "summary", "report", "compare", "research", "study", "studies", "history", "historical", "decade", "decades", "50", "years", "trend", "trends", "argo", "ipcc", "noaa", "fao", "unesco", "deoxygenation", "stratification", "warming", "carbon", "ecosystems", "fishery",
}

GREETING_WORDS = {"hi", "hello", "hey", "good morning", "good afternoon", "good evening", "help", "what can you do"}


def _get_llm_mode() -> Tuple[str, Optional[str]]:
    gemini_key = (
        os.environ.get("OCEANSENSE_GEMINI_API_KEY", "").strip()
        or os.environ.get("GEMINI_API_KEY", "").strip()
    )
    if gemini_key:
        return "hybrid_gemini", gemini_key
    ollama_url = os.environ.get("OCEANSENSE_OLLAMA_URL", "").strip()
    if ollama_url:
        return "hybrid_ollama", ollama_url
    return "offline_grounded", None


def _is_in_scope(question: str, station_names: List[str]) -> bool:
    q = question.lower().strip()
    if any(q == g or q.startswith(g + " ") or q.startswith(g + "!") for g in GREETING_WORDS):
        return True
    tokens = set(re.findall(r"[a-z0-9]+", q))
    if tokens & DOMAIN_KEYWORDS:
        return True
    for kw in DOMAIN_KEYWORDS:
        if " " in kw and kw in q:
            return True
    for name in station_names:
        for word in re.findall(r"[a-z0-9]{3,}", name.lower()):
            if word in q:
                return True
    return False


def _build_live_context(
    db: Session,
    question: str,
    user: Optional[User],
) -> Dict[str, Any]:
    q_lower = question.lower()
    loc_query = db.query(MonitoringLocation)
    if not user or user.role == "public":
        loc_query = loc_query.filter(MonitoringLocation.visibility == "public")
    elif user.role != "admin":
        loc_query = loc_query.filter(
            (MonitoringLocation.visibility == "public")
            | (MonitoringLocation.organization_id == user.organization_id)
        )

    locations = loc_query.order_by(MonitoringLocation.location_name.asc()).all()
    matched_locations = [
        loc for loc in locations
        if any(w in q_lower for w in re.findall(r"[a-z0-9]{4,}", loc.location_name.lower()))
        or (loc.region and loc.region.lower() in q_lower)
    ]
    target_locations = matched_locations if matched_locations else locations[:6]

    station_summaries: List[Dict[str, Any]] = []
    for loc in target_locations:
        obs_q = db.query(EnvironmentalObservation).filter(
            EnvironmentalObservation.location_id == loc.id,
            EnvironmentalObservation.verification_status == "validated",
        )
        if not user or user.role == "public":
            obs_q = obs_q.filter(EnvironmentalObservation.provenance_type != "simulated_demo")
        latest = obs_q.order_by(EnvironmentalObservation.observation_date.desc()).first()

        entry: Dict[str, Any] = {
            "id": loc.id,
            "name": loc.location_name,
            "region": loc.region,
            "has_active_sensor": loc.has_active_sensor,
            "is_demonstration": loc.is_demonstration,
            "visibility": loc.visibility,
            "latest_reading": None,
        }
        if latest:
            entry["latest_reading"] = {
                "code": latest.observation_code,
                "observed_at": latest.observation_date.strftime("%Y-%m-%d %H:%M UTC") if latest.observation_date else None,
                "ph": latest.ph,
                "ph_scale": latest.ph_scale,
                "temperature_c": latest.temperature,
                "salinity_psu": latest.salinity,
                "dissolved_oxygen_mg_l": latest.dissolved_oxygen,
                "qc_status": latest.qc_status,
                "provenance_type": latest.provenance_type,
            }
        station_summaries.append(entry)

    open_alerts: List[Dict[str, Any]] = []
    if user and user.role in ("researcher", "admin"):
        alert_q = db.query(AlertEvent).filter(AlertEvent.status == "open")
        if user.role != "admin" and user.organization_id is not None:
            alert_q = alert_q.filter(AlertEvent.organization_id == user.organization_id)
        for al in alert_q.order_by(AlertEvent.created_at.desc()).limit(5).all():
            open_alerts.append(
                {
                    "parameter": al.parameter,
                    "severity": al.severity,
                    "recorded_value": al.recorded_value,
                    "rule": al.threshold_rule,
                    "location_id": al.location_id,
                }
            )

    incident_count = db.query(IncidentReport).count()

    kb_matches: List[Dict[str, str]] = []
    for item in MARINE_KNOWLEDGE_BASE:
        score = sum(1 for kw in item["keywords"] if kw in q_lower)
        if score > 0:
            kb_matches.append({"title": item["title"], "summary": item["summary"], "_score": score})
    kb_matches.sort(key=lambda x: x["_score"], reverse=True)

    research_matches = search_research_docs(db, question, limit=3)

    return {
        "total_visible_stations": len(locations),
        "station_names": [l.location_name for l in locations],
        "matched_station_count": len(matched_locations),
        "stations": station_summaries,
        "open_alerts": open_alerts,
        "total_incidents": incident_count,
        "kb_matches": [{"title": k["title"], "summary": k["summary"]} for k in kb_matches[:2]],
        "research_matches": research_matches,
    }


def _call_gemini(api_key: str, question: str, context: Dict[str, Any]) -> str:
    model = os.environ.get("OCEANSENSE_GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    system_prompt = (
        "You are the OceanSense Ghana Marine Assistant embedded inside the OceanSense Ghana observatory platform. "
        "STRICT SCOPE RULE: Only answer questions about ocean bodies, coastal lagoons/estuaries, marine organisms, "
        "ocean acidification, water quality (pH, temperature, salinity, dissolved oxygen), and OceanSense Ghana "
        "stations, observations, alerts, or coastal incidents. Politely decline unrelated topics.\n"
        "GROUNDING RULE: Use ONLY the LIVE OBSERVATORY CONTEXT JSON below for station measurements, counts, and alerts. "
        "Never invent station readings or sensor numbers. If a station has no validated real-world readings yet, state that clearly. "
        "Keep answers concise, clear, and practical (under 180 words unless comparing multiple stations)."
    )
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": (
                            f"LIVE OBSERVATORY CONTEXT:\n{json.dumps(context, ensure_ascii=False)}\n\n"
                            f"USER QUESTION: {question}"
                        )
                    }
                ],
            }
        ],
        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 450},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    candidates = body.get("candidates") or []
    parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
    text = "".join(p.get("text", "") for p in parts).strip()
    if not text:
        raise ValueError("Empty response from Gemini API")
    return text


def _call_ollama(ollama_url: str, question: str, context: Dict[str, Any]) -> str:
    model = os.environ.get("OCEANSENSE_OLLAMA_MODEL", "gemma2:2b").strip() or "gemma2:2b"
    endpoint = ollama_url.rstrip("/") + "/api/generate"
    prompt = (
        "You are the OceanSense Ghana Marine Assistant. Answer ONLY questions about ocean bodies, marine organisms, "
        "water quality, ocean acidification, and OceanSense Ghana stations/data. Ground all station numbers strictly in "
        "the JSON context below and never invent measurements.\n\n"
        f"LIVE OBSERVATORY CONTEXT:\n{json.dumps(context, ensure_ascii=False)}\n\n"
        f"USER QUESTION: {question}\nASSISTANT:"
    )
    req = urllib.request.Request(
        endpoint,
        data=json.dumps({"model": model, "prompt": prompt, "stream": False}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=12) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    text = (body.get("response") or "").strip()
    if not text:
        raise ValueError("Empty response from Ollama")
    return text


def _offline_grounded_answer(question: str, context: Dict[str, Any], user: Optional[User]) -> Tuple[str, List[str]]:
    q = question.lower().strip()
    sources: List[str] = []
    parts: List[str] = []

    if any(q == g or q.startswith(g + " ") or q.startswith(g + "!") for g in GREETING_WORDS):
        return (
            "Hello! I'm the OceanSense Ghana marine assistant. Ask me about Ghana's ocean bodies "
            "(Gulf of Guinea, Volta Estuary, lagoons), marine organisms (sardinella, oysters, sea turtles, mangroves), "
            "ocean acidification thresholds, or live station readings.",
            ["OceanSense Marine KB"],
        )

    # Direct cause-and-effect science answers for parameter/threshold questions
    is_ph_q = bool(re.search(r"\bph\b", q)) or "acidif" in q or "acidic" in q
    is_decrease = any(w in q for w in ("decrease", "decreases", "drop", "drops", "fall", "falls", "low", "lower", "below", "under", "less than", "happen"))
    if is_ph_q and is_decrease:
        if any(w in q for w in ("below 7", "under 7", "< 7", "<7", "7")):
            parts.append(
                "If seawater pH drops below 7.0, it crosses from normal slightly alkaline ocean water (OceanSense baseline: 7.80–8.40) into acidic conditions:\n"
                "- Calcifying organisms (oysters, mussels, crabs, corals, pteropods) cannot build calcium carbonate shells and existing shells begin to dissolve.\n"
                "- Fish & larvae suffer gill/acid-base stress, impaired sensory behavior, and lower juvenile survival.\n"
                "- Operational note: Open coastal water in Ghana should not drop below 7.0—such a reading signals severe acid/industrial runoff, extreme estuarine freshwater input, or a sensor calibration fault."
            )
        else:
            parts.append(
                "When seawater pH decreases (below OceanSense's 7.80 coastal threshold), carbonate ion availability and aragonite saturation drop. "
                "This slows shell growth in West African mangrove oysters, mussels, crabs, and calcifying plankton, and increases metabolic stress on fish larvae."
            )
        sources.append("OceanSense Screening Rules")

    is_do_q = "oxygen" in q or "hypoxia" in q or bool(re.search(r"\bdo\b", q))
    if is_do_q and is_decrease:
        parts.append(
            "When dissolved oxygen (DO) drops below 4.0 mg/L, fish (including sardinella) and invertebrates experience hypoxic stress and flee nearshore waters. "
            "Below 2.0 mg/L creates hypoxic 'dead zones' that can cause rapid fish kills and benthic die-offs."
        )
        sources.append("OceanSense Screening Rules")

    is_temp_q = "temperature" in q or "temp" in q or "warming" in q or "hot" in q
    is_increase = any(w in q for w in ("increase", "increases", "rise", "rises", "high", "above", "warm", "warming", "hot", "happen"))
    if is_temp_q and is_increase:
        parts.append(
            "When coastal water temperature rises above 32.0 °C, seawater holds less dissolved oxygen, stratification strengthens (blocking nutrient upwelling), "
            "and pelagic fish such as sardinella shift offshore while corals and shellfish face thermal stress."
        )
        sources.append("OceanSense Screening Rules")

    asking_alerts = any(w in q for w in ("alert", "alerts", "warning", "critical", "triggered"))
    asking_stations = (
        context["matched_station_count"] > 0
        or any(w in q for w in ("station", "stations", "latest", "reading", "readings", "current", "today", "sensor", "data", "status", "compare"))
    )

    if asking_alerts:
        if user and user.role in ("researcher", "admin"):
            alerts = context["open_alerts"]
            if alerts:
                lines = [
                    f"- {a['parameter']} ({a['severity']}): {a['recorded_value']} — {a['rule']}"
                    for a in alerts
                ]
                parts.append(f"There are currently {len(alerts)} open threshold alert(s):\n" + "\n".join(lines))
            else:
                parts.append("There are currently no open threshold exceedance alerts in your workspace.")
            sources.append("Live Alerts DB")
        else:
            parts.append(
                "OceanSense flags readings outside coastal screening bounds (pH 7.80–8.40, Temp 18–32 °C, "
                "Salinity 30–38 PSU, Dissolved Oxygen < 4.00 mg/L). Sign in as staff to view live operational alerts."
            )
            sources.append("OceanSense Screening Rules")

    if asking_stations and context["stations"]:
        stations_to_show = context["stations"][:3]
        lines = []
        for s in stations_to_show:
            r = s["latest_reading"]
            if r:
                lines.append(
                    f"- {s['name']} ({r['observed_at']}): pH {r['ph'] if r['ph'] is not None else '—'}, "
                    f"Temp {r['temperature_c'] if r['temperature_c'] is not None else '—'} °C, "
                    f"Salinity {r['salinity_psu'] if r['salinity_psu'] is not None else '—'} PSU, "
                    f"DO {r['dissolved_oxygen_mg_l'] if r['dissolved_oxygen_mg_l'] is not None else '—'} mg/L"
                )
            else:
                lines.append(f"- {s['name']} ({s['region']}): No validated field readings recorded yet.")
        parts.append("Latest visible station data:\n" + "\n".join(lines))
        sources.append("Live Stations DB")

    if context.get("research_matches"):
        for rm in context["research_matches"][:2]:
            parts.append(
                f"{rm['title']} ({rm['source_attribution']}, {rm['year_range']}): {rm['excerpt']}"
            )
            sources.append(rm["source_attribution"])
    elif context["kb_matches"]:
        for kb in context["kb_matches"][:2]:
            parts.append(f"{kb['title']}: {kb['summary']}")
        sources.append("Ghana Marine & Organism KB")

    if not parts:
        parts.append(
            f"OceanSense currently tracks {context['total_visible_stations']} visible monitoring station(s) and "
            f"{context['total_incidents']} coastal incident report(s). Try asking about a specific station "
            "(e.g., Cape Coast, Tema, Takoradi), a water body (Gulf of Guinea, Volta Estuary), marine organisms "
            "(sardinella, oysters, sea turtles, mangroves), or what happens when pH, temperature, or oxygen changes."
        )
        sources.append("Live Stations DB")

    # Deduplicate sources preserving order
    unique_sources = list(dict.fromkeys(sources))
    return "\n\n".join(parts), unique_sources


@router.get("/status")
def assistant_status():
    mode, _ = _get_llm_mode()
    return {
        "mode": mode,
        "llm_configured": mode != "offline_grounded",
    }


@router.post("/ask", response_model=AssistantResponse)
def ask_assistant(
    payload: AssistantQuery,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    question = payload.question.strip()
    context = _build_live_context(db, question, user)
    suggestions = [
        "Latest readings at Cape Coast",
        "How does low pH affect oysters?",
        "Tell me about Ghana's coastal upwelling",
        "Which species live in Volta Estuary?",
    ]

    if not _is_in_scope(question, context["station_names"]):
        return AssistantResponse(
            answer=(
                "I'm the OceanSense Ghana marine assistant, so I can only help with ocean bodies, "
                "marine organisms, water quality, ocean acidification, and OceanSense Ghana station data."
            ),
            mode="offline_grounded",
            in_scope=False,
            sources=["Scope Guardrail"],
            suggestions=suggestions,
        )

    configured_mode, credential = _get_llm_mode()
    if configured_mode == "hybrid_gemini" and credential:
        try:
            answer = _call_gemini(credential, question, context)
            return AssistantResponse(
                answer=answer,
                mode="hybrid_gemini",
                in_scope=True,
                sources=["Gemini + Live OceanSense DB", "Ghana Marine KB"],
                suggestions=suggestions,
            )
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError, json.JSONDecodeError):
            pass

    if configured_mode == "hybrid_ollama" and credential:
        try:
            answer = _call_ollama(credential, question, context)
            return AssistantResponse(
                answer=answer,
                mode="hybrid_ollama",
                in_scope=True,
                sources=["Ollama + Live OceanSense DB", "Ghana Marine KB"],
                suggestions=suggestions,
            )
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError, json.JSONDecodeError):
            pass

    answer, sources = _offline_grounded_answer(question, context, user)
    return AssistantResponse(
        answer=answer,
        mode="offline_grounded",
        in_scope=True,
        sources=sources,
        suggestions=suggestions,
    )


@router.get("/research", response_model=List[ResearchDocOut])
def list_research_documents(db: Session = Depends(get_db)):
    docs = db.query(ResearchDocument).order_by(ResearchDocument.is_seeded.desc(), ResearchDocument.id.desc()).all()
    return [
        ResearchDocOut(
            id=d.id,
            title=d.title,
            source_attribution=d.source_attribution,
            topic=d.topic,
            year_range=d.year_range,
            excerpt=d.content[:220] + ("..." if len(d.content) > 220 else ""),
            is_seeded=d.is_seeded,
            created_at=d.created_at.isoformat() if d.created_at else "",
        )
        for d in docs
    ]


@router.post("/research", response_model=ResearchDocOut, status_code=status.HTTP_201_CREATED)
def create_research_document(
    payload: ResearchDocCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    doc = ResearchDocument(
        title=payload.title.strip(),
        source_attribution=payload.source_attribution.strip(),
        topic=payload.topic.strip(),
        year_range=payload.year_range.strip(),
        content=payload.content.strip(),
        is_seeded=False,
        uploaded_by_id=admin.id,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    sync_research_fts_doc(db, doc)
    log_system_audit(
        db,
        user_id=admin.id,
        action="RESEARCH_DOC_ADDED",
        affected_record=f"research:{doc.id}",
        description=f"Admin {admin.email} indexed research document '{doc.title}' ({doc.source_attribution}).",
    )
    db.commit()
    return ResearchDocOut(
        id=doc.id,
        title=doc.title,
        source_attribution=doc.source_attribution,
        topic=doc.topic,
        year_range=doc.year_range,
        excerpt=doc.content[:220] + ("..." if len(doc.content) > 220 else ""),
        is_seeded=doc.is_seeded,
        created_at=doc.created_at.isoformat() if doc.created_at else "",
    )


@router.post("/research/upload", response_model=ResearchDocOut, status_code=status.HTTP_201_CREATED)
async def upload_research_file(
    title: str = Form(..., min_length=3, max_length=255),
    source_attribution: str = Form(..., min_length=2, max_length=255),
    topic: str = Form("Marine Research"),
    year_range: str = Form("1975–2025"),
    file: UploadFile = File(...),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    filename = (file.filename or "research.txt").lower()
    raw = await file.read()
    if len(raw) > 2 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Research file must be 2 MB or smaller.")

    if filename.endswith((".txt", ".md", ".csv")):
        try:
            text_content = raw.decode("utf-8")
        except UnicodeDecodeError:
            text_content = raw.decode("latin-1", errors="replace")
    elif filename.endswith(".pdf"):
        try:
            import io
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(io.BytesIO(raw))
            text_content = "\n".join((page.extract_text() or "") for page in reader.pages).strip()
        except ImportError:
            raise HTTPException(
                status_code=400,
                detail="PDF text extraction requires 'pypdf'. Upload .txt, .md, or .csv, or paste the study summary directly.",
            )
    else:
        raise HTTPException(status_code=400, detail="Supported formats: .txt, .md, .csv (or .pdf with pypdf).")

    cleaned = " ".join(text_content.split())[:30000]
    if len(cleaned) < 20:
        raise HTTPException(status_code=400, detail="Uploaded file did not contain enough readable text (min 20 characters).")

    doc = ResearchDocument(
        title=title.strip(),
        source_attribution=source_attribution.strip(),
        topic=topic.strip(),
        year_range=year_range.strip(),
        content=cleaned,
        is_seeded=False,
        uploaded_by_id=admin.id,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    sync_research_fts_doc(db, doc)
    log_system_audit(
        db,
        user_id=admin.id,
        action="RESEARCH_DOC_UPLOADED",
        affected_record=f"research:{doc.id}",
        description=f"Admin {admin.email} uploaded research file '{file.filename}' as '{doc.title}'.",
    )
    db.commit()
    return ResearchDocOut(
        id=doc.id,
        title=doc.title,
        source_attribution=doc.source_attribution,
        topic=doc.topic,
        year_range=doc.year_range,
        excerpt=doc.content[:220] + ("..." if len(doc.content) > 220 else ""),
        is_seeded=doc.is_seeded,
        created_at=doc.created_at.isoformat() if doc.created_at else "",
    )


@router.delete("/research/{doc_id}")
def delete_research_document(
    doc_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    doc = db.query(ResearchDocument).filter(ResearchDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Research document not found.")
    title = doc.title
    db.delete(doc)
    db.commit()
    delete_research_fts_doc(db, doc_id)
    log_system_audit(
        db,
        user_id=admin.id,
        action="RESEARCH_DOC_DELETED",
        affected_record=f"research:{doc_id}",
        description=f"Admin {admin.email} removed research document '{title}'.",
    )
    db.commit()
    return {"status": "deleted", "id": doc_id}
