@echo off
setlocal
cd /d "%~dp0"

if exist ".venv\Scripts\python.exe" (
  set PY=.venv\Scripts\python.exe
) else if exist "..\Feegow-Faturamento\.venv\Scripts\python.exe" (
  set PY=..\Feegow-Faturamento\.venv\Scripts\python.exe
) else (
  set PY=python
)

set HEADLESS=false
"%PY%" bot_guias.py
endlocal
