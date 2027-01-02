"""Prompts 201, 212, 221, 229 — Honest local trilingual capability probe (en-IN, te-IN, ta-IN).

Never claims English-only tiny.en/small.en/parakeet or Kokoro English voices support Telugu or Tamil.
"""
from __future__ import annotations

import os
from pathlib import Path
import subprocess
import json


def _local_jarvis_root() -> Path:
    return Path(os.environ.get("LOCALAPPDATA", "")) / "Jarvis"


def _installed_windows_ocr_tags() -> list[str]:
    if os.name != "nt":
        return []
    script = (
        "Add-Type -AssemblyName System.Runtime.WindowsRuntime; "
        "[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]"
        "::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag }"
    )
    try:
        out = subprocess.check_output(
            ["powershell.exe", "-NoProfile", "-Command", script],
            text=True,
            timeout=5,
            stderr=subprocess.DEVNULL,
        )
        return [line.strip() for line in out.splitlines() if line.strip()]
    except Exception:
        return []


def _installed_onecore_voice_tags() -> list[str]:
    if os.name != "nt":
        return []
    script = (
        "[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Foundation,ContentType=WindowsRuntime]"
        "::AllVoices | ForEach-Object { $_.Language }"
    )
    try:
        out = subprocess.check_output(
            ["powershell.exe", "-NoProfile", "-Command", script],
            text=True,
            timeout=5,
            stderr=subprocess.DEVNULL,
        )
        return sorted({line.strip() for line in out.splitlines() if line.strip()})
    except Exception:
        return []


def probe_language_capabilities(
    root: Path | None = None,
    ocr_tags: list[str] | None = None,
    voice_tags: list[str] | None = None,
) -> dict:
    base = root if root is not None else _local_jarvis_root()
    ocr = ocr_tags if ocr_tags is not None else _installed_windows_ocr_tags()
    voices = voice_tags if voice_tags is not None else _installed_onecore_voice_tags()

    parakeet_ok = (base / "phase03" / "parakeet").exists()
    whisper_en_ok = (base / "phase01" / "tiny.en").exists() or (base / "phase03" / "small.en").exists()
    kokoro_en_ok = (base / "phase03" / "kokoro-v1.0.int8.onnx").exists()
    whisper_multi_ok = (base / "multilingual" / "whisper-multi").exists()
    indic_asr_ok = (base / "multilingual" / "indic-conformer").exists()
    indic_tts_te_ok = (base / "multilingual" / "indic-parler-te").exists() or any(v.lower().startswith("te") for v in voices)
    indic_tts_ta_ok = (base / "multilingual" / "indic-parler-ta").exists() or any(v.lower().startswith("ta") for v in voices)

    def _has_ocr(prefix: str) -> bool:
        return any(tag.lower().startswith(prefix) for tag in ocr)

    return {
        "installedOcrTags": ocr,
        "installedVoiceTags": voices,
        "locales": {
            "en-IN": {
                "asr": "ready" if (parakeet_ok or whisper_en_ok) else "missing-pack",
                "tts": "ready" if kokoro_en_ok else ("ready" if _has_ocr("en") and any(v.lower().startswith("en") for v in voices) else "missing-pack"),
                "ocr": "ready" if _has_ocr("en") else "missing-pack",
                "asrProviders": [p for p, ok in [("parakeet", parakeet_ok), ("whisper.en", whisper_en_ok)] if ok],
            },
            "te-IN": {
                "asr": "ready" if (indic_asr_ok or whisper_multi_ok) else "missing-pack",
                "tts": "ready" if indic_tts_te_ok else "missing-pack",
                "ocr": "ready" if _has_ocr("te") else "missing-pack",
                "reason": None if (indic_asr_ok or whisper_multi_ok) else "English-only tiny.en/small.en/parakeet cannot recognize Telugu speech.",
            },
            "ta-IN": {
                "asr": "ready" if (indic_asr_ok or whisper_multi_ok) else "missing-pack",
                "tts": "ready" if indic_tts_ta_ok else "missing-pack",
                "ocr": "ready" if _has_ocr("ta") else "missing-pack",
                "reason": None if (indic_asr_ok or whisper_multi_ok) else "English-only tiny.en/small.en/parakeet cannot recognize Tamil speech.",
            },
        },
        "agents": {
            "jarvis": {
                "en-IN": "ready" if kokoro_en_ok else "missing-pack",
                "te-IN": "ready" if indic_tts_te_ok else "missing-pack",
                "ta-IN": "ready" if indic_tts_ta_ok else "missing-pack",
            },
            "friday": {
                "en-IN": "ready" if kokoro_en_ok else "missing-pack",
                "te-IN": "ready" if indic_tts_te_ok else "missing-pack",
                "ta-IN": "ready" if indic_tts_ta_ok else "missing-pack",
            },
        },
    }


if __name__ == "__main__":
    print(json.dumps(probe_language_capabilities(), indent=2))
