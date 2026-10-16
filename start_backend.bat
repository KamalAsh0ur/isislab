@echo off
echo ========================================================
echo   ISIS Lab LIMS Backend Server - ISIS Lab maintainers
echo ========================================================
echo Starting API Server on http://localhost:8080...

set PATH=D:\isislab\mingw64\mingw64\bin;%PATH%
set ISISLAB_AUDIT_HMAC_KEY=12345678901234567890123456789012
set OPENSYLAB_AUDIT_HMAC_KEY=%ISISLAB_AUDIT_HMAC_KEY%
set ISISLAB_JWT_SECRET=12345678901234567890123456789012
set OPENSYLAB_JWT_SECRET=%ISISLAB_JWT_SECRET%
set JWT_SECRET=%ISISLAB_JWT_SECRET%
set ISISLAB_JWT_EXPIRATION_MINUTES=480
set OPENSYLAB_JWT_EXPIRATION_MINUTES=480

cd /d "D:\isislab"
if exist "D:\isislab\build\bin\isislab.exe" (
    "D:\isislab\build\bin\isislab.exe" --api --api-port 8080
) else (
    "D:\isislab\build\bin\OpenSylab.exe" --api --api-port 8080
)

