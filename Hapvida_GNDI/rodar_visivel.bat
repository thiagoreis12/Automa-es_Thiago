@echo off
setlocal
:: Roda com JANELA VISIVEL (dev / acompanhar)
set NODE_PATH=%~dp0node_modules;C:\Users\Hp\DOCUME~1\IMPLAN~1\NODE_M~1
set HAPVIDA_HEADLESS=false
node "%~dp0baixarDemonstrativoHapvida.js"
endlocal
