"""Prompts 012, 015, 016, 017 — Consensus, wake-variant, symbol-safety & draft tests."""
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import server
from command_speech import repair_transcript


class Batch2ConsensusTests(unittest.TestCase):
    def test_ctc_dropped_letter_matches_whisper_without_fuzzing_symbols_or_digits(self):
        # Exact real regression discovered in Prompt 010:
        self.assertTrue(server.consensus_match(
            "Wake up Jarvis search Google for Solar Eergy",
            "wake up Jarvis, search Google for solar energy.",
        ))
        # Wake speaker aliases canonicalize safely without merging Jarvis and Friday.
        self.assertTrue(server.consensus_match(
            "Wake up Jervis, search Google for solar energy",
            "Wake up Jarvis, search Google for solar energy.",
        ))
        self.assertFalse(server.consensus_match(
            "Wake up Jarvis, search Google for solar energy",
            "Wake up Friday, search Google for solar energy",
        ))
        # Technical symbols and digits MUST stay exact.
        self.assertFalse(server.consensus_match(
            "Jarvis search Google for C++",
            "Jarvis search Google for C",
        ))
        self.assertFalse(server.consensus_match(
            "Jarvis search Google for C#",
            "Jarvis search Google for C",
        ))
        self.assertFalse(server.consensus_match(
            "Jarvis search Google for 3.14 radians",
            "Jarvis search Google for 3.4 radians",
        ))
        # Short content words cannot fuzz-merge.
        self.assertFalse(server.consensus_match(
            "Jarvis search Google for cat videos",
            "Jarvis search Google for car videos",
        ))

    def test_indian_english_repairs_preserve_wake_and_targets(self):
        self.assertEqual(repair_transcript("wake of jarvis open calci"), "wake up jarvis open Calculator")
        self.assertEqual(repair_transcript("go to slip"), "go to sleep")
        self.assertEqual(repair_transcript("open watsapp"), "open WhatsApp")
        self.assertEqual(repair_transcript("hello desk"), "Halo desk")
        self.assertEqual(repair_transcript("Search Google for C++ pointers"), "Search Google for C++ pointers")


class Batch2DraftIsolationTests(unittest.IsolatedAsyncioTestCase):
    async def test_draft_skips_repair_and_solar_eergy_skips_small(self):
        origin = "http://127.0.0.1:45988"
        small, fast, ctc = Mock(), Mock(), Mock()
        ctc.recognize_audio.return_value = "Wake up Jarvis search Google for Solar Eergy"
        fast.recognize_audio.return_value = "wake up Jarvis, search Google for solar energy."
        small.recognize_audio.return_value = "my friend uses g mail and whats up app"
        with patch.object(server, "origin", origin, create=True), patch.multiple(
            server, quick_input=fast, voice_input=small, command_input=ctc,
            detect_and_prepare=lambda *args: np.ones(1200),
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=server.app), base_url=origin,
                headers={"Origin": origin, "Authorization": "Bearer " + server.token,
                         "Content-Type": "application/octet-stream"},
            ) as client:
                r = await client.post("/voice/recognize?hint=name", content=bytes(132000))
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json()["text"], "wake up Jarvis, search Google for solar energy.")
                self.assertEqual(r.headers["x-jarvis-decoder"], "consensus")
                small.recognize_audio.assert_not_called()

                d = await client.post("/voice/recognize?hint=draft", content=bytes(132000))
                self.assertEqual(d.status_code, 200)
                # Dictated draft must preserve raw literal words without command rewriting.
                self.assertEqual(d.json()["text"], "my friend uses g mail and whats up app")


if __name__ == "__main__":
    unittest.main()
