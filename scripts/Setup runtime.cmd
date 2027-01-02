@echo off
setlocal
cd /d "%~dp0"
set "ENVROOT=%LOCALAPPDATA%\Jarvis\runtime\0.1.0-rc2"
set "PY=%ENVROOT%\Scripts\python.exe"
echo Requires Python 3.13 x64. Downloads locked Python dependencies and local speech files. Ctrl+C cancels. Rerun to retry.
if not exist "%PY%" (
  py -3.13 -m venv "%ENVROOT%" || goto fail
)
"%PY%" -m pip install -r requirements.lock || goto fail
"%PY%" -m pip check || goto fail
"%PY%" scripts\prepare_speech.py || goto fail
"%PY%" scripts\prepare_voice.py || goto fail
"%PY%" -c "import sys;sys.path.insert(0,'backend');from voice import CUES,VOICES,VoiceOutput;v=VoiceOutput();print('Preparing local replies for both voices');sum(bool(v.render(t,s)) for t in CUES for s in VOICES)" || goto fail
echo Ready. Install Ollama separately for local reasoning and vision. See README.md.
exit /b 0
:fail
echo Setup failed. Fix the error above and retry.
pause
exit /b 1
