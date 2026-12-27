@echo off
setlocal
cd /d "%~dp0"
set "PYTHON=%LOCALAPPDATA%\Jarvis\phase01\venv\Scripts\python.exe"
if not exist "%PYTHON%" goto setup
"%PYTHON%" -c "import win32cred" 2>nul || goto setup
"%PYTHON%" backend\groq_credentials.py
pause
exit /b
:setup
echo Run Setup.cmd before configuring Groq.
pause
exit /b 1
