"""Prompts 024, 025, 026 — Voice loudness/headroom parity, cache privacy & deterministic routing."""
import io
from pathlib import Path
import sys
import unittest
import wave

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import voice
import routing


class VoiceIdentityAndCacheTests(unittest.TestCase):
    def test_mastering_parity_headroom_and_no_clipping(self):
        rng = np.random.default_rng(7)
        t = np.arange(24000 * 2) / 24000
        # Synthetic speech-like broadband test signal (not a pure single-freq buzz)
        raw = 0.25 * (np.sin(2 * np.pi * 155 * t) + 0.6 * np.sin(2 * np.pi * 310 * t)
                      + 0.35 * np.sin(2 * np.pi * 2200 * t) + 0.08 * rng.normal(size=t.size))
        jarvis_out = voice.master_ai_voice(raw, 24000, female=False)
        friday_out = voice.master_ai_voice(raw, 24000, female=True)
        for name, sig in (("jarvis", jarvis_out), ("friday", friday_out)):
            peak = float(np.max(np.abs(sig)))
            rms = float(np.sqrt(np.mean(sig * sig)))
            self.assertLessEqual(peak, 0.95, f"{name} clipped peak={peak}")
            self.assertGreater(rms, 0.12, f"{name} too quiet rms={rms}")
            self.assertLess(rms, 0.28, f"{name} too loud rms={rms}")
        # Loudness parity between both voices stays tight.
        j_rms = float(np.sqrt(np.mean(jarvis_out * jarvis_out)))
        f_rms = float(np.sqrt(np.mean(friday_out * friday_out)))
        self.assertLess(abs(j_rms - f_rms), 0.05)

    def test_private_dynamic_text_and_non_unit_speed_never_cached(self):
        vo = voice.VoiceOutput()
        for private in (
            "Your email draft to alice@example.com is ready.",
            "The capacitor stores energy in an electric field.",
            "Screen text: secret equation V = IR",
            "Search Google for my private notes",
        ):
            self.assertFalse(vo.cached(private, "jarvis", 1.0))
            self.assertFalse(vo.cached(private, "friday", 1.0))
        # Changed playback speed bypasses the normal-speed cache.
        self.assertFalse(vo.cached("Opening Calculator.", "jarvis", 1.2))
        self.assertFalse(vo.cached("Opening Calculator.", "friday", 0.85))
        # Separate speaker cache directories prevent wrong-agent playback.
        self.assertNotEqual(vo._cache_path("Opening Calculator.", "jarvis"),
                            vo._cache_path("Opening Calculator.", "friday"))

    def test_deterministic_routes_bypass_llm(self):
        for q in ("what time is it", "what is today's date", "what is 17 * 23", "system status"):
            action = routing.action_for(q)
            self.assertIsNotNone(action, f"Expected direct route for {q!r}")


if __name__ == "__main__":
    unittest.main()
