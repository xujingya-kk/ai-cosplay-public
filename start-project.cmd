@echo off
setlocal

rem Role Co-Play unified launcher
set "PROJECT_ROOT=%~dp0"

echo Starting Role Co-Play...

start "Role Co-Play Backend" /D "%PROJECT_ROOT%" cmd /k "title Role Co-Play Backend && node backend\server.mjs"
start "Role Co-Play Frontend" /D "%PROJECT_ROOT%" cmd /k "title Role Co-Play Frontend && node node_modules\vinext\dist\cli.js build && node node_modules\vinext\dist\cli.js start --port 3001"
start "Role Co-Play Proxy" /D "%PROJECT_ROOT%" cmd /k "title Role Co-Play Proxy && node public-proxy.mjs"

echo Waiting for the application to become ready...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$deadline = (Get-Date).AddMinutes(2); do { Start-Sleep -Seconds 1; try { $response = Invoke-WebRequest -UseBasicParsing http://localhost:3000/ -TimeoutSec 3; $ready = $response.StatusCode -eq 200 } catch { $ready = $false } } while (-not $ready -and (Get-Date) -lt $deadline); if (-not $ready) { Write-Host 'The application did not become ready within 2 minutes.' -ForegroundColor Red; exit 1 }"
if errorlevel 1 goto :failed
start "" http://localhost:3000/

echo.
echo Role Co-Play services started.
echo App: http://localhost:3000/
echo Close the three service windows to stop the project.
pause
exit /b 0

:failed
echo.
echo Startup failed. Check the three service windows for the error message.
pause
exit /b 1
