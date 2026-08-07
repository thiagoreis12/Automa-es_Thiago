@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias...
  call npm install
)
echo.
echo Se o portal pedir codigo de verificacao por e-mail, crie o arquivo codigo.txt
echo nesta pasta com o codigo assim que ele chegar no e-mail.
echo.
node loginInicial.js
pause
