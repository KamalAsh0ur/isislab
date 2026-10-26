@echo off
setlocal EnableDelayedExpansion
title ISIS Lab Desktop - Starting Services
echo ============================================
echo   ISIS Lab Desktop - Starting Services...
echo   Publisher: ISIS Lab maintainers
echo   https://github.com/KamalAsh0ur/isislab
echo ============================================
echo.

rem Change to the application directory
cd /d "%~dp0"

rem ──────────────────────────────────────────────
rem 1. Resolve lab data directory from Registry
rem ──────────────────────────────────────────────
set ISISLAB_DATA_DIR=

rem Check HKLM (64-bit and 32-bit WOW64)
for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\ISISlab" /v DataDir /reg:64 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\ISISlab" /v DataDir 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\WOW6432Node\ISISlab" /v DataDir 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\ISISlab" /v DataDir /reg:32 2^>nul') do set ISISLAB_DATA_DIR=%%B

rem Check HKCU (64-bit and 32-bit)
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKCU\SOFTWARE\ISISlab" /v DataDir /reg:64 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKCU\SOFTWARE\ISISlab" /v DataDir 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKCU\SOFTWARE\WOW6432Node\ISISlab" /v DataDir 2^>nul') do set ISISLAB_DATA_DIR=%%B

rem Fallback to legacy OpenSylab registry keys
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\OpenSylab" /v DataDir /reg:64 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\OpenSylab" /v DataDir 2^>nul') do set ISISLAB_DATA_DIR=%%B
if "%ISISLAB_DATA_DIR%"=="" for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\WOW6432Node\OpenSylab" /v DataDir 2^>nul') do set ISISLAB_DATA_DIR=%%B

rem Disk discovery fallback if registry key is not accessible
if "%ISISLAB_DATA_DIR%"=="" if exist "D:\ISISlabData\isislab_data.manifest" set ISISLAB_DATA_DIR=D:\ISISlabData
if "%ISISLAB_DATA_DIR%"=="" if exist "D:\ISISlabData" set ISISLAB_DATA_DIR=D:\ISISlabData
if "%ISISLAB_DATA_DIR%"=="" if exist "C:\ISISlabData\isislab_data.manifest" set ISISLAB_DATA_DIR=C:\ISISlabData
if "%ISISLAB_DATA_DIR%"=="" if exist "C:\ISISlabData" set ISISLAB_DATA_DIR=C:\ISISlabData

if not "%ISISLAB_DATA_DIR%"=="" goto :have_datadir

echo WARNING: No lab data directory found in Registry or standard drives.
echo ISIS Lab will use local database [development/standalone mode].
echo.
if "%ISISLAB_AUDIT_HMAC_KEY%"=="" set ISISLAB_AUDIT_HMAC_KEY=12345678901234567890123456789012
if "%OPENSYLAB_AUDIT_HMAC_KEY%"=="" set OPENSYLAB_AUDIT_HMAC_KEY=12345678901234567890123456789012
if "%ISISLAB_JWT_SECRET%"=="" set ISISLAB_JWT_SECRET=12345678901234567890123456789012
if "%OPENSYLAB_JWT_SECRET%"=="" set OPENSYLAB_JWT_SECRET=12345678901234567890123456789012
if "%JWT_SECRET%"=="" set JWT_SECRET=12345678901234567890123456789012
goto :start_services

:have_datadir
echo Lab Data Directory: %ISISLAB_DATA_DIR%
echo.

rem ──────────────────────────────────────────────
rem 2. Load secrets from data directory if present
rem ──────────────────────────────────────────────
if exist "%ISISLAB_DATA_DIR%\config\secrets\audit_hmac.key" (
    set /p ISISLAB_AUDIT_HMAC_KEY=<"%ISISLAB_DATA_DIR%\config\secrets\audit_hmac.key"
    set OPENSYLAB_AUDIT_HMAC_KEY=!ISISLAB_AUDIT_HMAC_KEY!
)

if exist "%ISISLAB_DATA_DIR%\config\secrets\jwt_secret.key" (
    set /p ISISLAB_JWT_SECRET=<"%ISISLAB_DATA_DIR%\config\secrets\jwt_secret.key"
    set OPENSYLAB_JWT_SECRET=!ISISLAB_JWT_SECRET!
    set JWT_SECRET=!ISISLAB_JWT_SECRET!
)

set OPENSYLAB_JWT_EXPIRATION_MINUTES=480
set ISISLAB_JWT_EXPIRATION_MINUTES=480

rem Set production environment and production CORS origin [desktop Nginx port 80]
if "%ISISLAB_ENV%"=="" set ISISLAB_ENV=production
if "%ISISLAB_CORS_ORIGIN%"=="" set ISISLAB_CORS_ORIGIN=http://localhost
if "%OPENSYLAB_CORS_ORIGIN%"=="" set OPENSYLAB_CORS_ORIGIN=%ISISLAB_CORS_ORIGIN%

echo Secrets and environment loaded.
echo.

:start_services
rem ──────────────────────────────────────────────
rem 3. Start Nginx web server [serves frontend]
rem ──────────────────────────────────────────────
tasklist /FI "IMAGENAME eq nginx.exe" 2>nul | findstr /I "nginx.exe" >nul
if not errorlevel 1 goto :nginx_running

if not exist "nginx\nginx.exe" goto :nginx_missing
echo Starting Nginx web server...
set NGINX_DIR=%~dp0nginx
if "%NGINX_DIR:~-1%"=="\" set NGINX_DIR=%NGINX_DIR:~0,-1%
start "" /D "%NGINX_DIR%" "%NGINX_DIR%\nginx.exe" -p "%NGINX_DIR%"
echo Nginx web server started.
goto :after_nginx

:nginx_running
echo Nginx web server is already running.
goto :after_nginx

:nginx_missing
echo WARNING: Nginx not found. Frontend will not be served locally.

:after_nginx

rem ──────────────────────────────────────────────
rem 4. Start ISIS Lab backend
rem ──────────────────────────────────────────────
set EXE_TO_RUN=isislab.exe
if not exist "%EXE_TO_RUN%" if exist "OpenSylab.exe" set EXE_TO_RUN=OpenSylab.exe
if not exist "%EXE_TO_RUN%" if exist "opensylab.exe" set EXE_TO_RUN=opensylab.exe

tasklist /FI "IMAGENAME eq %EXE_TO_RUN%" 2>nul | findstr /I "%EXE_TO_RUN%" >nul
if not errorlevel 1 goto :backend_running

if "%ISISLAB_DATA_DIR%"=="" goto :backend_standalone

echo Starting ISIS Lab backend with data: %ISISLAB_DATA_DIR%
start "ISIS Lab Backend" /MIN "%EXE_TO_RUN%" --api --data-dir "%ISISLAB_DATA_DIR%"
goto :backend_started

:backend_standalone
echo Starting ISIS Lab backend in standalone mode...
start "ISIS Lab Backend" /MIN "%EXE_TO_RUN%" --api

:backend_started
echo Backend service started.
goto :after_backend

:backend_running
echo ISIS Lab backend is already running.

:after_backend
echo.
echo ============================================
echo   ISIS Lab Desktop is running!
echo   Launching Desktop App Window...
echo ============================================

rem Give services a brief moment to initialize before opening the window
timeout /t 2 /nobreak >nul 2>&1

rem Check if native desktop app launcher is present
if exist "isislab_app.exe" (
    start "" "isislab_app.exe"
    exit /b 0
)

rem Discover Microsoft Edge or Chrome for dedicated chromeless app window
set BROWSER_EXE=
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe
if "%BROWSER_EXE%"=="" if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe
if "%BROWSER_EXE%"=="" if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe
if "%BROWSER_EXE%"=="" if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe
if "%BROWSER_EXE%"=="" if exist "%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe" set BROWSER_EXE=%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe
if "%BROWSER_EXE%"=="" if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set BROWSER_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe

set PROFILE_DIR=%LOCALAPPDATA%\ISISlab\app_profile
if not exist "%PROFILE_DIR%" mkdir "%PROFILE_DIR%" >nul 2>&1

if not "%BROWSER_EXE%"=="" (
    start "" "%BROWSER_EXE%" --app=http://localhost --user-data-dir="%PROFILE_DIR%" --window-size=1440,900
) else (
    start "" http://localhost
)

exit /b 0
