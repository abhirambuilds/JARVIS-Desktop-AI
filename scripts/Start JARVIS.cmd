@echo off
setlocal
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
if not exist "%LOCALAPPDATA%\Jarvis\runtime\0.1.0-rc2\Scripts\python.exe" (
  echo Run Setup runtime.cmd first.
  pause
  exit /b 1
)
start "" "%~dp0runtime\electron.exe" "%CD%" %*
