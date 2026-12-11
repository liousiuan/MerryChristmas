@echo off
setlocal
cd /d "%~dp0.."
where node.exe >nul 2>nul || (echo Node.js 22.12+ is required. & exit /b 1)
where npm.cmd >nul 2>nul || (echo npm is required. & exit /b 1)
where python.exe >nul 2>nul || (echo Python 3.11+ is required. & exit /b 1)
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major<22||major===22&&minor<12?1:0)" || (echo Node.js 22.12+ is required. & exit /b 1)
python -c "import sys; sys.exit(sys.version_info < (3, 11))" || (echo Python 3.11+ is required. & exit /b 1)
if not exist ".studio-venv\Scripts\python.exe" (
  python -m venv .studio-venv
  if errorlevel 1 exit /b 1
)
".studio-venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r backend\requirements.txt || exit /b 1
call npm ci --no-audit --no-fund || exit /b 1
call npm run build:studio || exit /b 1
".studio-venv\Scripts\python.exe" -m backend.app || exit /b 1
echo Christmas Studio is ready. Run scripts\start.bat and open http://127.0.0.1:8000/admin/login
