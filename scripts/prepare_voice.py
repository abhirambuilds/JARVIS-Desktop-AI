"""Download the offline Kokoro files once."""

import hashlib
import tarfile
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


def prepare_commands():
    folder = ASSETS / "parakeet"
    files = ("model.int8.onnx", "tokens.txt")
    if all((folder / name).is_file() for name in files):
        return
    folder.mkdir(parents=True, exist_ok=True)
    bundle = "sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8"
    url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/" + bundle + ".tar.bz2"
    archive = folder / "download.part"
    if not archive.exists():
        with urllib.request.urlopen(url, timeout=180) as response, archive.open("wb") as output:
            shutil.copyfileobj(response, output)
    try:
        with archive.open("rb") as source:
            digest = hashlib.file_digest(source, "sha256").hexdigest()
        if digest != "17f945007b52ccd8b7200ffc7c5652e9e8e961dfdf479cefcabd06cf5703630b":
            raise ValueError("Command recognizer download failed verification. Run setup again.")
        with tarfile.open(archive) as data:
            for name in files:
                with data.extractfile("./" + bundle + "/" + name) as source:
                    temp = folder / (name + ".part")
                    with temp.open("wb") as output:
                        shutil.copyfileobj(source, output)
                    temp.replace(folder / name)
    finally:
        archive.unlink(missing_ok=True)


def main():
    prepare_commands()
    download(ASSETS, RELEASE, FILES)
    download(ASSETS / "small.en", SPEECH, SPEECH_FILES)


if __name__ == "__main__":
    main()
