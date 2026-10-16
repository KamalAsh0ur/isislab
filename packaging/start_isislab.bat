@echo off
echo ============================================
echo   ISIS Lab Desktop - Starting Services...
echo   Publisher: ISIS Lab maintainers
echo ============================================
echo.

rem ──────────────────────────────────────────────
rem 1. Resolve lab data directory from Registry
rem ──────────────────────────────────────────────
set ISISLAB_DATA_DIR=
for /f "tokens=2*" %%A in (
    'reg query "HKLM\SOFTWARE\ISISlab" /v DataDir 2^>nul'
) do set ISISLAB_DATA_DIR=%%B

rem Fallback to legacy Registry key if not found
if "%ISISLAB_DATA_DIR%"=="" (
    for /f "tokens=2*" %%A in (
        'reg query "HKLM\SOFTWARE\OpenSylab" /v DataDir 2^>nul'
    ) do set ISISLAB_DATA_DIR=%%B
)

if "%ISISLAB_DATA_DIR%"=="" (
    echo WARNING: No lab data directory found in Registry.
    echo   ISIS Lab will use local database (development/standalone mode).
    echo   For production: reinstall ISIS Lab and configure data directory.
    echo.
    rem Fall back to environment-based secrets for development
    if "%ISISLAB_AUDIT_HMAC_KEY%"=="" set ISISLAB_AUDIT_HMAC_KEY=12345678901234567890123456789012
    if "%OPENSYLAB_AUDIT_HMAC_KEY%"=="" set OPENSYLAB_AUDIT_HMAC_KEY=%ISISLAB_AUDIT_HMAC_KEY%
    if "%ISISLAB_JWT_SECRET%"=="" set ISISLAB_JWT_SECRET=12345678901234567890123456789012
    if "%OPENSYLAB_JWT_SECRET%"=="" set OPENSYLAB_JWT_SECRET=%ISISLAB_JWT_SECRET%
    if "%JWT_SECRET%"=="" set JWT_SECRET=%ISISLAB_JWT_SECRET%
    goto :start_services
)

echo Lab Data Directory: %ISISLAB_DATA_DIR%
echo.

rem ──────────────────────────────────────────────
rem 2. Verify data directory exists and is valid
rem ──────────────────────────────────────────────
if not exist "%ISISLAB_DATA_DIR%" (
    echo ERROR: Lab data directory does not exist: %ISISLAB_DATA_DIR%
    echo   Please check your storage drive or reinstall ISIS Lab.
    pause
    exit /b 1
)

if not exist "%ISISLAB_DATA_DIR%\isislab_data.manifest" (
    echo WARNING: Data manifest not found in %ISISLAB_DATA_DIR%.
    echo   Initializing or migrating existing data repository...
)

rem ──────────────────────────────────────────────
rem 3. Load secrets from data directory
rem ──────────────────────────────────────────────
if exist "%ISISLAB_DATA_DIR%\config\secrets\audit_hmac.key" (
    set /p ISISLAB_AUDIT_HMAC_KEY=<"%ISISLAB_DATA_DIR%\config\secrets\audit_hmac.key"
    set OPENSYLAB_AUDIT_HMAC_KEY=%ISISLAB_AUDIT_HMAC_KEY%
) else (
    echo ERROR: Audit HMAC key not found at:
    echo   %ISISLAB_DATA_DIR%\config\secrets\audit_hmac.key
    echo   Please restore from backup or check permissions.
    pause
    exit /b 1
)

if exist "%ISISLAB_DATA_DIR%\config\secrets\jwt_secret.key" (
    set /p ISISLAB_JWT_SECRET=<"%ISISLAB_DATA_DIR%\config\secrets\jwt_secret.key"
    set OPENSYLAB_JWT_SECRET=%ISISLAB_JWT_SECRET%
    set JWT_SECRET=%ISISLAB_JWT_SECRET%
) else (
    echo WARNING: JWT secret not found. Using audit key as fallback.
    set ISISLAB_JWT_SECRET=%ISISLAB_AUDIT_HMAC_KEY%
    set OPENSYLAB_JWT_SECRET=%ISISLAB_AUDIT_HMAC_KEY%
    set JWT_SECRET=%ISISLAB_AUDIT_HMAC_KEY%
)

set OPENSYLAB_JWT_EXPIRATION_MINUTES=480
set ISISLAB_JWT_EXPIRATION_MINUTES=480

echo Secrets loaded from data directory.
echo.

:start_services

rem ──────────────────────────────────────────────
rem 4. Change to the application directory
rem ──────────────────────────────────────────────
cd /d "%~dp0"

rem ──────────────────────────────────────────────
rem 5. Start Nginx web server (serves frontend)
rem ──────────────────────────────────────────────
if exist "nginx\nginx.exe" (
    cd nginx
    start "" nginx.exe
    cd ..
    echo Nginx web server started.
) else (
    echo WARNING: Nginx not found. Frontend will not be served locally.
)

rem ──────────────────────────────────────────────
rem 6. Start ISIS Lab backend with data directory
rem ──────────────────────────────────────────────
set EXE_TO_RUN=isislab.exe
if not exist "%EXE_TO_RUN%" (
    if exist "OpenSylab.exe" set EXE_TO_RUN=OpenSylab.exe
    if exist "opensylab.exe" set EXE_TO_RUN=opensylab.exe
)

if "%ISISLAB_DATA_DIR%"=="" (
    echo Starting ISIS Lab backend (standalone mode)...
    start "" "%EXE_TO_RUN%" --api
) else (
    echo Starting ISIS Lab backend with data: %ISISLAB_DATA_DIR%
    start "" "%EXE_TO_RUN%" --api --data-dir "%ISISLAB_DATA_DIR%"
)

echo.
echo ============================================
echo   ISIS Lab Desktop is running.
echo   Publisher: ISIS Lab maintainers
echo ============================================
