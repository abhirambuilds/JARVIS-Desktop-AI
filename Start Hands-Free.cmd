@echo off
setlocal
cd /d "%~dp0"
if not exist "%LOCALAPPDATA%\Jarvis\phase01\venv\Scripts\python.exe" goto setup
if not exist "node_modules\electron\dist\electron.exe" goto setup
if not exist "dist\index.html" goto setup
start "" "node_modules\electron\dist\electron.exe" . --hands-free
exit /b
:setup
echo Please run Setup.cmd first.
pause
exit /b 1
