"""Download the offline Kokoro files once."""

import os
from pathlib import Path
import shutil
import urllib.request

ASSETS = Path(os.environ["LOCALAPPDATA"]) / "Jarvis" / "phase03"
RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
FILES = ("kokoro-v1.0.int8.onnx", "voices-v1.0.bin")
SPEECH_FILES = ("config.json", "tokenizer.json", "vocabulary.txt", "model.bin")
SPEECH = "https://huggingface.co/Systran/faster-whisper-small.en/resolve/main"


def download(directory, release, files):
    directory.mkdir(parents=True, exist_ok=True)
    for name in files:
        destination = directory / name
        if destination.is_file() and destination.stat().st_size:
            continue
        print("Downloading", name, flush=True)
        temporary = destination.with_suffix(destination.suffix + ".part")
        with urllib.request.urlopen(f"{release}/{name}", timeout=180) as response, temporary.open("wb") as output:
            shutil.copyfileobj(response, output)
        temporary.replace(destination)


def main():
    download(ASSETS, RELEASE, FILES)
    download(ASSETS / "small.en", SPEECH, SPEECH_FILES)


if __name__ == "__main__":
    main()
