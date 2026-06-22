@echo off
REM ============================================================
REM  Detailer Appraisal Tracker - one-click local launcher.
REM  Double-click this file to start Docker, the database,
REM  the API, and the web app. Then open http://localhost:5173
REM ============================================================
title Detailer Appraisal Tracker - launcher
echo Starting the Detailer Appraisal Tracker (DB + API + Web)...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1"
echo.
echo ------------------------------------------------------------
echo  If it started cleanly, open:  http://localhost:5173
echo  Login: user ID + password  (admin / admin12345 by default - change it after first sign-in)
echo  Add everyone else from the in-app Users screen (each gets their own ID + password).
echo  Two minimized PowerShell windows (API + Web) are now running.
echo  Close them (or run "docker stop detailer-db") to stop.
echo ------------------------------------------------------------
pause
