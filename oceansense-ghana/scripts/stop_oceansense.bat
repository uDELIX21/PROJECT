@echo off
title Stop OceanSense Ghana
echo Stopping OceanSense Ghana server processes...
taskkill /FI "WINDOWTITLE eq OceanSense Ghana Server*" /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :8000 ^| findstr LISTENING') do (
    taskkill /PID %%a /F >nul 2>&1
)
echo OceanSense Ghana has been stopped. Your SQLite database and uploaded files are preserved.
pause
