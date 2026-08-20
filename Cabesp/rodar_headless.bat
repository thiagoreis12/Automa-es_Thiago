@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias...
  call npm install
  call npx playwright install chrome
)
set HEADLESS=true
call npm run dev -- %*
endlocal
