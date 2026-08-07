@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias...
  call npm install
)
if not exist perfil-navegador\Default (
  echo.
  echo Nenhum login salvo ainda. Rode primeiro: rodar_login.bat
  echo.
  pause
  exit /b 1
)
node baixarDemonstrativosConectaSaude.js
pause
