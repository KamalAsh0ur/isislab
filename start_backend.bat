@echo off
echo ========================================================
echo   ISIS Lab LIMS Backend Server - ISIS Lab maintainers
echo ========================================================
echo Starting API Server on http://localhost:8080...

rem Secrets must come from the environment - never hardcode them here.
rem Generate your own, e.g. in PowerShell:
rem   $env:ISISLAB_JWT_SECRET = -join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
rem   $env:ISISLAB_AUDIT_HMAC_KEY = -join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
if "%ISISLAB_JWT_SECRET%"=="" (
    echo ERROR: ISISLAB_JWT_SECRET is not set. Generate your own secret and set it before starting.
    exit /b 1
)
if "%ISISLAB_AUDIT_HMAC_KEY%"=="" (
    echo ERROR: ISISLAB_AUDIT_HMAC_KEY is not set. Generate your own secret and set it before starting.
    exit /b 1
)
set OPENSYLAB_JWT_SECRET=%ISISLAB_JWT_SECRET%
set OPENSYLAB_AUDIT_HMAC_KEY=%ISISLAB_AUDIT_HMAC_KEY%
if "%ISISLAB_JWT_EXPIRATION_MINUTES%"=="" set ISISLAB_JWT_EXPIRATION_MINUTES=480
set OPENSYLAB_JWT_EXPIRATION_MINUTES=%ISISLAB_JWT_EXPIRATION_MINUTES%

cd /d "%~dp0"
if exist "%~dp0build\bin\isislab.exe" (
    "%~dp0build\bin\isislab.exe" --api --api-port 8080
) else (
    "%~dp0build\bin\OpenSylab.exe" --api --api-port 8080
)
