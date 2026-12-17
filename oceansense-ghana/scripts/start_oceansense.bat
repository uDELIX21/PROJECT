@echo off
title OceanSense Ghana Server
cd /d "%~dp0\..\backend"

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found. Run installation steps in docs\WINDOWS_INSTALLATION.md first.
    pause
    exit /b 1
)

call ".venv\Scripts\activate.bat"

echo Ensuring SQLite database schema is up to date...
alembic upgrade head

set HOST=127.0.0.1
set PORT=8000
if exist "..\.env" (
    for /f "usebackq tokens=1,2 delims==" %%A in ("..\.env") do (
        if "%%A"=="OCEANSENSE_HOST" set HOST=%%B
        if "%%A"=="OCEANSENSE_PORT" set PORT=%%B
    )
)

echo.
echo ========================================================
echo   OceanSense Ghana is starting on http://%HOST%:%PORT%
echo   Press Ctrl+C in this window to shut down safely.
echo ========================================================
echo.

start "" "http://127.0.0.1:%PORT%"
uvicorn app.main:app --host %HOST% --port %PORT%
