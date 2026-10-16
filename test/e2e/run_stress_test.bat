@echo off
echo Installing requirements...
pip install -r requirements.txt
if %errorlevel% neq 0 (
    echo Failed to install requirements.
    exit /b %errorlevel%
)

echo.
echo Starting Locust Stress Test...
echo.
echo ========================================================
echo Web UI: http://localhost:8089
echo Press Ctrl+C to stop the test.
echo ========================================================
echo.

locust -f locustfile.py --host http://localhost:8080/api/v1
