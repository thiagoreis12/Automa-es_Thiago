@echo off
setlocal
:: Lista submenus do portal apos login (debug)
set NODE_PATH=%~dp0node_modules;C:\Users\Hp\DOCUME~1\IMPLAN~1\NODE_M~1
set UNIMED_HEADLESS=false
node "%~dp0baixarDemonstrativoUnimed.js" --listar-menus
endlocal
