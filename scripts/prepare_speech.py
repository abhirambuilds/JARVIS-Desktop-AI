"""Fetch only the English tiny checkpoint files and render a fixed, offline test utterance."""
import os
from pathlib import Path
import shutil
import subprocess
import urllib.request

ROOT = Path(os.environ["LOCALAPPDATA"]) / "Jarvis" / "phase01"
model = ROOT / "tiny.en"
model.mkdir(parents=True, exist_ok=True)
if not (ROOT / "reference.wav").exists():
    subprocess.run(["powershell.exe", "-NoProfile", "-Command", r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,16,1)
$voice.SetOutputToWaveFile("$env:LOCALAPPDATA\Jarvis\phase01\reference.wav", $format)
$voice.Speak('Jarvis, please check the system status and show the latest performance report.')
$voice.Dispose()
"""], check=True)

for filename in ("config.json", "vocabulary.txt", "tokenizer.json", "model.bin"):
    dest = model / filename
    if dest.exists():
        continue
    print("Downloading", filename, flush=True)
    url = "https://huggingface.co/Systran/faster-whisper-tiny.en/resolve/main/" + filename
    temp = dest.with_suffix(".part")
    with urllib.request.urlopen(url, timeout=120) as response, temp.open("wb") as file:
        shutil.copyfileobj(response, file)
    temp.replace(dest)



