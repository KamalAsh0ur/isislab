@echo off
echo Stopping ISIS Lab services...

rem Change to the application directory
cd /d "%~dp0"

rem Kill backend executables
taskkill /F /IM isislab.exe 2>nul
taskkill /F /IM OpenSylab.exe 2>nul
taskkill /F /IM opensylab.exe 2>nul

rem Stop Nginx gracefully
if exist "nginx\nginx.exe" (
    cd nginx
    nginx.exe -s quit 2>nul
    cd ..
)

echo ISIS Lab services stopped.
