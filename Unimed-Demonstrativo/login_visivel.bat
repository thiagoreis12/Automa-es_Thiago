@echo off
setlocal
:: Login manual Unimed — salva session_unimed.json para reutilizar
set NODE_PATH=%~dp0node_modules;C:\Users\Hp\DOCUME~1\IMPLAN~1\NODE_M~1
set UNIMED_HEADLESS=false
node "%~dp0baixarDemonstrativoUnimed.js" --login-only
endlocal
