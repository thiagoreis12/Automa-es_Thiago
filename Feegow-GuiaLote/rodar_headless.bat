@echo off
setlocal
cd /d "%~dp0"

REM Prefere venv local; senão usa o do Feegow-Faturamento (sem alterar aquele projeto)
if exist ".venv\Scripts\python.exe" (
  set PY=.venv\Scripts\python.exe
) else if exist "..\Feegow-Faturamento\.venv\Scripts\python.exe" (
  set PY=..\Feegow-Faturamento\.venv\Scripts\python.exe
) else (
  set PY=python
)

set HEADLESS=true
"%PY%" bot_guias.py
endlocal
