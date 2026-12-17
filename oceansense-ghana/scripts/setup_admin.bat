@echo off
title OceanSense Ghana — Initial Administrator Setup
cd /d "%~dp0\..\backend"

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at backend\.venv
    echo Please follow docs\WINDOWS_INSTALLATION.md first.
    pause
    exit /b 1
)

call ".venv\Scripts\activate.bat"
echo Applying SQLite database migrations...
alembic upgrade head
if errorlevel 1 (
    echo [ERROR] Database migration failed.
    pause
    exit /b 1
)

echo.
python setup_admin.py
echo.
pause
