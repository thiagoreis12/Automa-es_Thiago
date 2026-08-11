@echo off
setlocal
:: Unimed Ourinhos — download em segundo plano (headless)
set NODE_PATH=%~dp0node_modules;C:\Users\Hp\DOCUME~1\IMPLAN~1\NODE_M~1
set UNIMED_HEADLESS=true
node "%~dp0baixarDemonstrativoUnimed.js"
endlocal
