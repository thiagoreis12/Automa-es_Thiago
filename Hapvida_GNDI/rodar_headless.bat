@echo off
setlocal
:: Roda em SEGUNDO PLANO (headless / producao)
set NODE_PATH=%~dp0node_modules;C:\Users\Hp\DOCUME~1\IMPLAN~1\NODE_M~1
set HAPVIDA_HEADLESS=true
node "%~dp0baixarDemonstrativoHapvida.js"
endlocal
