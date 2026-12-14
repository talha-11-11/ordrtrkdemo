@echo off
REM Blue Drop Water demo - double-click to start (keep this window open)
cd /d "%~dp0"
if not exist .env (
  echo .env file is missing. Copy .env.example to .env and fill it in first.
  pause
  exit /b 1
)
if not exist node_modules call npm install
if not exist .next call npm run build
call npm run laptop
pause
