"""Prompt 013 — Deterministic 125-case negative corpus + quiet speech positives."""
import io
import os
from pathlib import Path
import sys
import unittest
import wave

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from command_speech import detect_and_prepare, greeting, is_phantom


def _pcm(samples):
    return np.clip(samples, -32767, 32767).astype("<i2").tobytes()


class PhantomCorpusTests(unittest.TestCase):
    def test_100_audio_negatives_produce_zero_detections(self):
        rng = np.random.default_rng(20270102)
        sr = 16000
        negatives = []

        # 25 silence, DC-offset, and sub-threshold hiss clips
        for i in range(25):
            n = 16000 + (i % 5) * 4000
            dc = (i % 7 - 3) * 18.0
            hiss = rng.normal(0.0, 2.0 + (i % 6) * 6.0, n)
            negatives.append((f"silence_{i}", _pcm(np.full(n, dc) + hiss)))

        # 25 steady fan / AC low-frequency rumble & brown noise clips
        for i in range(25):
            n = 24000
            t = np.arange(n) / sr
            freq = 40.0 + i * 3.0
            amp = 200.0 + (i % 5) * 180.0
            hum = amp * np.sin(2 * np.pi * freq * t) + 0.5 * amp * np.sin(2 * np.pi * (freq * 2) * t)
            white = rng.normal(0.0, 1.0, n)
            brown = np.cumsum(white)
            brown = brown / max(1.0, np.max(np.abs(brown))) * (120.0 + i * 8.0)
            negatives.append((f"fan_{i}", _pcm(hum + brown)))

        # 25 keyboard click / tap / impulse burst clips
        for i in range(25):
            n = 24000
            sig = np.zeros(n, dtype=np.float32)
            clicks = 1 + (i % 4)
            for c in range(clicks):
                pos = 2000 + c * 4200
                burst = rng.normal(0.0, 9000.0, 180) * np.exp(-np.arange(180) / (18.0 + (i % 5) * 4.0))
                sig[pos:pos + 180] += burst
            negatives.append((f"click_{i}", _pcm(sig)))

        # 25 pure and modulated notification tones (250–3600 Hz)
        for i in range(25):
            n = 22400
            t = np.arange(n) / sr
            f0 = 250.0 + i * 135.0
            env = np.minimum(1.0, t * 25.0) * np.minimum(1.0, (n / sr - t) * 25.0)
            mod = 0.72 + 0.28 * np.sin(2 * np.pi * (8.0 + (i % 6) * 4.0) * t)
            tone = 4200.0 * np.sin(2 * np.pi * f0 * t) * mod * env
            negatives.append((f"tone_{i}", _pcm(np.pad(tone, (3200, 3200)))))

        self.assertEqual(len(negatives), 100)
        false_hits = [name for name, pcm in negatives if detect_and_prepare(pcm) is not None]
        self.assertEqual(false_hits, [], f"Negative audio triggered VAD: {false_hits}")

    def test_25_hallucination_strings_and_greetings_gated(self):
        phantoms = [
            "", "   ", "you", "You.", "thank you", "Thank you.", "thanks for watching",
            "Thank you for watching!", "please subscribe", "subscribe", "like and subscribe",
            "blank audio", "music", "applause", "laughter", "silence", "inaudible",
            "subtitles by the amara org community", "Subtitles by XYZ", "Transcribed by Bot",
            "Captioned by Demo", "...", "?!", " — ", "THANK YOU",
        ]
        self.assertEqual(len(phantoms), 25)
        for p in phantoms:
            self.assertTrue(is_phantom(p), f"Failed phantom filter: {p!r}")
        for g in ("hi", "Hello.", "HEY", "hello there", "hey there"):
            self.assertTrue(greeting(g), f"Failed greeting check: {g!r}")
        for cmd in ("hello jarvis open calculator", "open calculator", "hey friday what time is it"):
            self.assertFalse(greeting(cmd), f"Command misclassified as greeting: {cmd!r}")

    def test_quiet_speech_positives_preserved(self):
        ref = Path(os.environ["LOCALAPPDATA"]) / "Jarvis" / "phase01" / "reference.wav"
        if not ref.is_file():
            self.skipTest("reference.wav not installed")
        with wave.open(str(ref)) as f:
            x = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2").astype(np.float32)
            if f.getframerate() != 16000:
                x = np.interp(np.arange(0, len(x), f.getframerate() / 16000), np.arange(len(x)), x)
        for scale in (0.08, 0.12, 0.25, 1.0):
            pcm = _pcm(np.pad(x * scale, (3200, 3200)))
            self.assertIsNotNone(detect_and_prepare(pcm), f"Dropped quiet speech at scale={scale}")


if __name__ == "__main__":
    unittest.main()
