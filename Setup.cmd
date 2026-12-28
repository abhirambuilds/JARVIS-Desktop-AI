@echo off
setlocal
cd /d "%~dp0"
set "VENV=%LOCALAPPDATA%\Jarvis\phase01\venv"
where ollama >nul 2>&1 || goto fail
if not exist "%VENV%\Scripts\python.exe" py -3.13 -m venv "%VENV%"
"%VENV%\Scripts\python.exe" -m pip install -r requirements.lock || goto fail
"%VENV%\Scripts\python.exe" scripts\prepare_speech.py || goto fail
"%VENV%\Scripts\python.exe" scripts\prepare_voice.py || goto fail
"%VENV%\Scripts\python.exe" -c "import sys; sys.path.insert(0,'backend'); from voice import CUES, VOICES, VoiceOutput; v=VoiceOutput(); [v.render(t,s) for s in VOICES for t in CUES]" || goto fail
ollama pull qwen3:4b || goto fail
ollama pull qwen3-vl:2b || goto fail
call npm.cmd ci --no-audit --no-fund || goto fail
node -e "require('electron')" || goto fail
call npm.cmd run build || goto fail
echo Ready. Open Start JARVIS.cmd.
pause
exit /b 0
:fail
echo Setup stopped. Check Python 3.13, Node 24, Ollama and internet access.
pause
exit /b 1
