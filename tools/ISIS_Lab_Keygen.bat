@echo off
setlocal
cd /d "%~dp0"
title ISIS Lab License Key Generator - ISIS Lab maintainers

REM Launch the Keygen GUI
powershell.exe -ExecutionPolicy Bypass -NoProfile -WindowStyle Hidden -File "%~dp0keygen_gui.ps1"

if %ERRORLEVEL% neq 0 (
    echo.
    echo Running Keygen in Interactive Console Mode...
    "%~dp0..\build\bin\keygen.exe" --interactive
    pause
)
