@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node.exe" (
  echo Extract the whole Tamaya server ZIP before starting.
  pause
  exit /b 1
)
"runtime\node.exe" "server\start.mjs" %*
if errorlevel 1 pause
