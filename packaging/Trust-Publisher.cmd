@echo off
:: =====================================================================
:: ISIS Lab - Trust Publisher Certificate
:: Publisher: Kamal Ashour from ISIS Lab maintainers ([removed])
:: =====================================================================
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [!] Requesting administrative privileges...
    powershell -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo =====================================================================
echo  ISIS Lab - Authenticode Root Trust Installer
echo  Publisher: Kamal Ashour from ISIS Lab maintainers
echo =====================================================================
echo.

set "CERT_FILE=%~dp0ISISLab.cer"
if not exist "%CERT_FILE%" (
    echo [-] Error: Certificate file not found: %CERT_FILE%
    pause
    exit /b 1
)

echo [+] Registering certificate into Trusted Root Certification Authorities...
certutil -addstore root "%CERT_FILE%"

echo [+] Registering certificate into Trusted Publishers...
certutil -addstore trustedpublisher "%CERT_FILE%"

echo.
echo [OK] Successfully registered Kamal Ashour from ISIS Lab maintainers as a Trusted Publisher!
echo [OK] Windows SmartScreen and UAC will now recognize the publisher without warnings.
echo.
pause
