import re
from typing import Dict, List
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import SessionLocal, engine
from app.models import ResearchDocument


SEED_RESEARCH_DOCS: List[Dict[str, str]] = [
    {
        "title": "Global 50-Year Surface Ocean Acidification Time Series",
        "source_attribution": "NOAA / IPCC AR6 / Station ALOHA & BATS (1970s–2020s)",
        "topic": "Ocean Acidification",
        "year_range": "1970–2025",
        "content": (
            "Multi-decadal ocean time-series stations (including Station ALOHA in the North Pacific and BATS in the "
            "North Atlantic) combined with global shipboard surveys since the 1970s show that open-ocean surface pH "
            "has declined by roughly 0.0018 to 0.0020 pH units per year, totaling ~0.1 pH units (~26–30% increase in "
            "hydrogen ion concentration) since pre-industrial times. As the ocean absorbs roughly 25–30% of annual "
            "anthropogenic CO2 emissions, dissolved CO2 reacts with seawater to form carbonic acid, lowering carbonate "
            "ion (CO3^2-) availability and aragonite saturation state (Omega_arag). Coastal waters exhibit larger "
            "short-term pH swings than the open ocean due to upwelling, river runoff, and biological respiration."
        ),
    },
    {
        "title": "50-Year Ocean Heat Uptake & Upper-Ocean Stratification",
        "source_attribution": "IPCC AR6 / Argo Network / WMO (1971–2024)",
        "topic": "Ocean Warming & Physics",
        "year_range": "1971–2024",
        "content": (
            "Over 90% of the excess heat trapped in Earth's climate system since 1971 has been absorbed by the global "
            "ocean. Warming of the upper 700 meters has strengthened vertical density stratification, which slows "
            "vertical mixing between warm sunlit surface waters and deeper nutrient-rich layers. Stronger stratification "
            "also reduces oxygen replenishment from the atmosphere into subsurface waters."
        ),
    },
    {
        "title": "Global & Coastal Deoxygenation (Hypoxia Expansion)",
        "source_attribution": "UNESCO-IOC / GO2NE (1960s–2024)",
        "topic": "Deoxygenation & Hypoxia",
        "year_range": "1960–2024",
        "content": (
            "Over the past 50+ years, the global ocean has lost roughly 2% of its dissolved oxygen inventory, while "
            "coastal hypoxic zones ('dead zones' with DO < 2.0 mg/L, or stress thresholds < 4.0 mg/L) have expanded "
            "sharply near harbours, river deltas, and urbanizing coastlines. Warmer seawater holds less dissolved oxygen "
            "physically, while nutrient runoff fuels algal blooms whose decomposition consumes bottom-water oxygen."
        ),
    },
    {
        "title": "Gulf of Guinea & Ghana Seasonal Coastal Upwelling Dynamics",
        "source_attribution": "FAO / GCLME / IRD West Africa Oceanography (1970s–2024)",
        "topic": "Gulf of Guinea Upwelling",
        "year_range": "1970–2024",
        "content": (
            "Along Ghana's ~550 km northern Gulf of Guinea coastline, the eastward Guinea Current interacts with "
            "coastal winds and shelf bathymetry to drive two seasonal upwelling periods: a major upwelling from July "
            "to September and a minor upwelling between December and February. During upwelling, cooler (20–24 °C), "
            "higher-salinity, nutrient-rich, and slightly lower-pH subsurface water rises onto the continental shelf, "
            "triggering phytoplankton blooms that support the entire coastal food web."
        ),
    },
    {
        "title": "Ghana Sardinella & Pelagic Fishery Recruitment vs. Ocean Climate",
        "source_attribution": "FAO / CECAF / MFRD Ghana Fisheries Studies (1970s–2024)",
        "topic": "Marine Organisms & Fisheries",
        "year_range": "1970–2024",
        "content": (
            "Five decades of catch and hydrographic records in the Gulf of Guinea demonstrate that round sardinella "
            "(Sardinella aurita, locally 'eban') and flat sardinella (S. maderensis) recruitment correlate closely with "
            "the intensity and timing of the July–September coastal upwelling. Anchovy, chub mackerel, and yellowfin/skipjack "
            "tuna also shift distribution with sea surface temperature anomalies, thermocline depth, and coastal "
            "dissolved oxygen levels."
        ),
    },
    {
        "title": "Calcifying Organisms, Aragonite Saturation & Mangrove Oysters",
        "source_attribution": "UNESCO-IOC / West African Estuarine Ecology (1975–2024)",
        "topic": "Marine Organisms & Acidification",
        "year_range": "1975–2024",
        "content": (
            "Calcifying marine organisms—including West African mangrove oysters (Crassostrea tulipa), mussels, "
            "crabs, corals, pteropods, foraminifera, and coccolithophores—depend on sufficient carbonate ions to "
            "precipitate aragonite or calcite shells. Decadal laboratory and field studies show that when seawater pH "
            "drops below ~7.80 (Total scale) or aragonite saturation falls toward 1.0–1.5, larval shell formation slows, "
            "metabolic energy costs rise, and early-life survival declines."
        ),
    },
    {
        "title": "Volta Estuary, Keta & Sakumo Lagoons Hydrological & Salinity Shifts",
        "source_attribution": "Regional Limnology & Ghana Coastal Wetland Studies (1965–2024)",
        "topic": "Estuaries & Lagoons",
        "year_range": "1965–2024",
        "content": (
            "Long-term observations of Ghana's Volta Estuary (Ada Foah), Keta Lagoon, Sakumo Lagoon, and Densu Delta "
            "highlight how river regulation, tidal exchange, and seasonal rainfall govern brackish salinity (ranging "
            "from ~5 PSU during peak freshwater outflow to >35 PSU in evaporative dry-season lagoons). These estuarine "
            "bodies serve as vital nurseries for juvenile tilapia, penaeid shrimp, swimming crabs, and mangrove oysters."
        ),
    },
    {
        "title": "Sea Turtles, Sargassum Inflows & Blue-Carbon Mangroves",
        "source_attribution": "UNEP Abidjan Convention / Eastern Atlantic Marine Surveys (1980s–2024)",
        "topic": "Coastal Ecosystems & Megafauna",
        "year_range": "1980–2024",
        "content": (
            "Sandy beaches across Ada, Keta, Prampram, and Ghana's Western Region support nesting Olive Ridley, Green, "
            "and Leatherback sea turtles, while offshore waters host Atlantic humpback and bottlenose dolphins. "
            "Red and white mangroves (Rhizophora, Avicennia) stabilize eroding shores and store 'blue carbon'. Since 2011, "
            "recurrent pelagic Sargassum seaweed blooms across the tropical Atlantic have periodically washed onto West "
            "African beaches, locally depleting nearshore dissolved oxygen during decomposition."
        ),
    },
]


def ensure_research_fts_and_seed() -> None:
    """Create SQLite FTS5 index (if supported) and seed 50-year research corpus once."""
    with engine.begin() as conn:
        try:
            conn.exec_driver_sql(
                """
                CREATE VIRTUAL TABLE IF NOT EXISTS research_documents_fts USING fts5(
                    doc_id UNINDEXED,
                    title,
                    source_attribution,
                    topic,
                    content
                );
                """
            )
        except Exception:
            # FTS5 unavailable in custom SQLite builds; fallback LIKE search still works
            pass

    db: Session = SessionLocal()
    try:
        existing_titles = {r[0] for r in db.query(ResearchDocument.title).all()}
        added: List[ResearchDocument] = []
        for item in SEED_RESEARCH_DOCS:
            if item["title"] not in existing_titles:
                doc = ResearchDocument(
                    title=item["title"],
                    source_attribution=item["source_attribution"],
                    topic=item["topic"],
                    year_range=item["year_range"],
                    content=item["content"],
                    is_seeded=True,
                )
                db.add(doc)
                added.append(doc)
        if added:
            db.commit()
            for doc in added:
                db.refresh(doc)
                sync_research_fts_doc(db, doc)
        else:
            # Ensure FTS table is populated if DB existed prior to FTS creation
            try:
                cnt = db.execute(text("SELECT COUNT(*) FROM research_documents_fts")).scalar() or 0
                if cnt == 0:
                    for doc in db.query(ResearchDocument).all():
                        sync_research_fts_doc(db, doc)
            except Exception:
                pass
    finally:
        db.close()


def sync_research_fts_doc(db: Session, doc: ResearchDocument) -> None:
    try:
        db.execute(text("DELETE FROM research_documents_fts WHERE doc_id = :did"), {"did": doc.id})
        db.execute(
            text(
                "INSERT INTO research_documents_fts (doc_id, title, source_attribution, topic, content) "
                "VALUES (:did, :title, :src, :topic, :content)"
            ),
            {
                "did": doc.id,
                "title": doc.title,
                "src": doc.source_attribution,
                "topic": doc.topic,
                "content": doc.content,
            },
        )
        db.commit()
    except Exception:
        db.rollback()


def delete_research_fts_doc(db: Session, doc_id: int) -> None:
    try:
        db.execute(text("DELETE FROM research_documents_fts WHERE doc_id = :did"), {"did": doc_id})
        db.commit()
    except Exception:
        db.rollback()


def search_research_docs(db: Session, query: str, limit: int = 3) -> List[Dict[str, str]]:
    stop = {"what", "when", "where", "how", "does", "have", "with", "from", "about", "that", "this", "into", "over", "past", "show", "tell", "give", "need", "know", "will", "happen", "when", "the"}
    raw_tokens = re.findall(r"[a-z0-9]{2,}", query.lower())
    tokens = [t for t in raw_tokens if (len(t) >= 3 or t in {"ph", "do"}) and t not in stop]
    if "ph" in raw_tokens:
        tokens.extend(["acidification", "carbonate", "aragonite"])
    if "oxygen" in raw_tokens or "do" in raw_tokens or "hypoxia" in raw_tokens:
        tokens.extend(["oxygen", "hypoxia", "deoxygenation"])
    tokens = list(dict.fromkeys(tokens))
    if not tokens:
        docs = db.query(ResearchDocument).order_by(ResearchDocument.id.asc()).limit(limit).all()
        return [
            {
                "title": d.title,
                "source_attribution": d.source_attribution,
                "topic": d.topic,
                "year_range": d.year_range,
                "excerpt": d.content[:650],
            }
            for d in docs
        ]

    # Try FTS5 OR query first
    fts_query = " OR ".join(f'"{t}"' for t in tokens[:8])
    try:
        rows = db.execute(
            text(
                "SELECT doc_id FROM research_documents_fts "
                "WHERE research_documents_fts MATCH :q "
                "ORDER BY bm25(research_documents_fts) LIMIT :lim"
            ),
            {"q": fts_query, "lim": limit},
        ).fetchall()
        if rows:
            ids = [r[0] for r in rows]
            docs_by_id = {
                d.id: d
                for d in db.query(ResearchDocument).filter(ResearchDocument.id.in_(ids)).all()
            }
            return [
                {
                    "title": docs_by_id[i].title,
                    "source_attribution": docs_by_id[i].source_attribution,
                    "topic": docs_by_id[i].topic,
                    "year_range": docs_by_id[i].year_range,
                    "excerpt": docs_by_id[i].content[:650],
                }
                for i in ids
                if i in docs_by_id
            ]
    except Exception:
        pass

    # Fallback Python token scoring
    all_docs = db.query(ResearchDocument).all()
    scored = []
    for d in all_docs:
        hay = f"{d.title} {d.topic} {d.source_attribution} {d.content}".lower()
        score = sum(1 for t in tokens if t in hay)
        if score > 0:
            scored.append((score, d))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [
        {
            "title": d.title,
            "source_attribution": d.source_attribution,
            "topic": d.topic,
            "year_range": d.year_range,
            "excerpt": d.content[:650],
        }
        for _, d in scored[:limit]
    ]
