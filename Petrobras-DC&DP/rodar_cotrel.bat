@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias...
  call npm install
)
set PETROBRAS_ENV_FILE=.env.cotrel
node baixarDemonstrativoPetrobras.js
pause
