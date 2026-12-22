@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or later is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node -e "if(+process.versions.node.split('.')[0]<20) process.exit(1)"
if errorlevel 1 (
  echo Please install Node.js 20 or later.
  pause
  exit /b 1
)
node scripts/build.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
echo Wait for the server address below, then open it in your browser.
node scripts/serve.mjs
pause
