@echo off
setlocal
cd /d "%~dp0.."
if not defined STUDIO_HOST set "STUDIO_HOST=127.0.0.1"
if not defined STUDIO_PORT set "STUDIO_PORT=8000"
if not exist "dist-studio\studio.html" (
  call scripts\setup.bat
  if errorlevel 1 exit /b 1
)
if not exist ".studio-venv\Scripts\python.exe" (
  call scripts\setup.bat
  if errorlevel 1 exit /b 1
)
echo Christmas Studio: http://%STUDIO_HOST%:%STUDIO_PORT%/admin/login
echo Christmas Wonderland: http://%STUDIO_HOST%:%STUDIO_PORT%/
".studio-venv\Scripts\python.exe" -m uvicorn backend.app.main:app --host "%STUDIO_HOST%" --port "%STUDIO_PORT%"
exit /b %errorlevel%
