# OceanSense Ghana — Windows 11 Installation, Startup & Shutdown Guide

## Prerequisites (One-Time Setup)
1. **Python 3.11+** (ensure **"Add python.exe to PATH"** is checked during installation).
2. **Node.js 18 LTS or newer** (only needed if you want to rebuild the frontend; a pre-built `frontend/dist` bundle is already included).

## Step 1: Extract & Configure
1. Extract `oceansense_ghana` to a local folder, for example `C:\OceanSenseGhana`.
2. Copy `.env.example` to `.env` in the project root (`C:\OceanSenseGhana\.env`) and set a random `OCEANSENSE_SECRET_KEY`.
   - By default, `OCEANSENSE_HOST=127.0.0.1` binds to `localhost` only.
   - To allow other devices on your same local network (LAN) to connect later, change `OCEANSENSE_HOST=0.0.0.0` in `.env` and allow port `8000` through Windows Defender Firewall for Private networks.

## Step 2: Create Python Virtual Environment & Install Dependencies
Open **Command Prompt** or **PowerShell** in `C:\OceanSenseGhana\backend`:
```bat
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Step 3: Initialize Database & First Administrator
Double-click `scripts\setup_admin.bat` (or run from Command Prompt):
```bat
scripts\setup_admin.bat
```
This runs Alembic SQLite migrations (`alembic upgrade head`) and prompts you to create the first administrator account securely (no default password is hardcoded).

*(Optional)* To load the **SIMULATED** demonstration dataset for testing:
```bat
cd C:\OceanSenseGhana
backend\.venv\Scripts\python.exe scripts\seed_demo.py seed
```
Before real deployment, remove demonstration data via the Admin Portal (**Remove Demo Data**) or:
```bat
backend\.venv\Scripts\python.exe scripts\seed_demo.py clear
```

## Step 4: Starting the Application
Double-click `scripts\start_oceansense.bat`.
- The server starts on `http://127.0.0.1:8000` and opens your default browser automatically.
- Keep the terminal window open while using the application.

## Step 5: Shutting Down Safely
- Press **Ctrl + C** inside the `OceanSense Ghana Server` terminal window, **or**
- Double-click `scripts\stop_oceansense.bat`.
- All data in `data\oceansense.db` and `data\uploads\` is preserved across restarts.
