# OceanSense Ghana

A locally deployable **marine water quality, ocean acidification monitoring, and public
environmental incident reporting** platform for Ghana (SDG 14: Life Below Water).

Public visitors can explore monitoring locations on an interactive map, report
pollution incidents with photo/PDF evidence, and browse validated observations and
learn resources — no account required. Researchers log in to record and verify
water-quality measurements (pH, temperature, salinity, dissolved oxygen) with a full
audit trail. Administrators manage users, review incidents, and back up / restore the
local database.

## Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Recharts, Leaflet (OpenStreetMap with offline fallback) |
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy ORM, Pydantic, Alembic, Argon2, PyJWT |
| **Database & storage** | Local SQLite (`data/oceansense.db`), local uploads (`data/uploads/`), local ZIP backups (`data/backups/`) |
| **Build** | Vite — production bundle via `npm run build`, served automatically by the backend |

## Repository layout

```
oceansense-ghana/
├── backend/                # FastAPI app
│   ├── app/                # config, models, security, routers/
│   ├── alembic/            # migrations (incl. versions/)
│   ├── tests/              # pytest suite
│   ├── setup_admin.py      # secure first-administrator creation
│   └── requirements.txt
├── frontend/
│   ├── src/                # React pages, components, tests (Vitest)
│   ├── public/images/      # site imagery
│   └── dist/               # build output (npm run build; git-ignored)
├── docs/                   # installation, admin setup, user guide, testing report
├── scripts/                # Windows start/stop/setup + demo seed
└── .env.example            # environment template (copy to .env)
```

## Quick start (Windows)

Full step-by-step guide: **[docs/WINDOWS_INSTALLATION.md](docs/WINDOWS_INSTALLATION.md)**.

```bat
:: 1. configure (set a random OCEANSENSE_SECRET_KEY)
copy .env.example .env

:: 2. backend: venv + dependencies
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt

:: 3. database schema + first administrator (interactive, no default password)
cd ..
scripts\setup_admin.bat

:: 4. run (applies migrations, starts server, opens the app)
scripts\start_oceansense.bat      :: stop with scripts\stop_oceansense.bat
```

The backend automatically serves the built SPA from `frontend/dist/` at
`http://127.0.0.1:8000`. Generate that bundle once with `npm install && npm run build`
inside `frontend/` (Node.js 18+), or develop against it in dev mode below.

### Development mode (any OS)

```bash
# backend
cd backend
python -m venv .venv && .venv/bin/pip install -r requirements.txt
alembic upgrade head
python setup_admin.py            # or: python -m app.seed_demo for SIMULATED data
uvicorn app.main:app --reload --port 8000

# frontend (separate shell) — only needed when editing UI source
cd frontend
npm install
npm run dev                      # http://localhost:5173 (proxies /api to :8000)
```

## Documentation

| Doc | Contents |
|---|---|
| [docs/WINDOWS_INSTALLATION.md](docs/WINDOWS_INSTALLATION.md) | Install, start, shut down on Windows 11 |
| [docs/ADMIN_SETUP.md](docs/ADMIN_SETUP.md) | First administrator, researcher accounts, backups |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Role guides: public, researcher, administrator |
| [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) | Automated test & build verification results |

## Tests

```bash
cd backend && pytest -q          # backend API suite
cd frontend && npm test          # frontend Vitest suite
```

## Security & data handling

- **No hardcoded administrator password** — create the first admin with `setup_admin.py`
  (minimum 8 characters, letter + number).
- Passwords are **Argon2**-hashed; API tokens are **JWT**-signed with `OCEANSENSE_SECRET_KEY`.
- Set a random `OCEANSENSE_SECRET_KEY` in `.env` before first run and keep `.env` out of version control.
- Public incident reports store contact details privately; staff emails never appear in
  public timelines.
- This repository intentionally **excludes runtime data**: `.env`, `data/` (SQLite
  database, uploads, backups), secret keys, virtual environments, and `node_modules/`.

## Demo data (optional)

```bash
python scripts/seed_demo.py      # seeds clearly-labelled SIMULATED records
```

Demonstration records are always labelled **SIMULATED** in the UI and can be removed
from **Admin → Demonstration Data** before live deployment.
