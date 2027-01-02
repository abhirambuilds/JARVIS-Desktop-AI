"""Regression tests for the randomized paired voice benchmark harness."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import voice_benchmark as vb


class PairedBenchmarkTests(unittest.TestCase):
    def test_empty_sample_set_rejected(self):
        with self.assertRaises(ValueError):
            vb.build_trials([], ("jarvis", "friday"), ("jarvis", "friday"), 1, 42)
        with self.assertRaises(ValueError):
            vb.build_trials(vb.held_out_cases(), (), ("jarvis",), 1, 42)
        with self.assertRaises(ValueError):
            vb.build_trials(vb.held_out_cases(), ("jarvis",), ("friday",), 0, 42)

    def test_seeded_order_and_summary_separate_hits_misses_and_errors(self):
        a = vb.build_trials(vb.held_out_cases(), ("jarvis", "friday"), ("jarvis", "friday"), 1, 7)
        b = vb.build_trials(vb.held_out_cases(), ("jarvis", "friday"), ("jarvis", "friday"), 1, 7)
        c = vb.build_trials(vb.held_out_cases(), ("jarvis", "friday"), ("jarvis", "friday"), 1, 99)
        self.assertEqual(a, b)
        self.assertNotEqual(a, c)
        self.assertEqual(len(a), len(vb.held_out_cases()) * 4)

        rows = [
            {"id": "calc", "kind": "command", "input_speaker": "jarvis", "addressed_agent": "jarvis",
             "heard": "Open Calculator", "ok": True, "ms": 50.0, "decoder": "parakeet"},
            {"id": "stop", "kind": "stop", "input_speaker": "friday", "addressed_agent": "jarvis",
             "heard": "Jarvis stop", "ok": True, "ms": 80.0, "decoder": "parakeet"},
            {"id": "calc", "kind": "command", "input_speaker": "jarvis", "addressed_agent": "friday",
             "heard": "Open Chrome", "ok": False, "ms": 90.0, "decoder": "tiny"},
        ]
        tts_rows = [
            {"text": "Opening Calculator.", "voice": "jarvis", "ms": 2.0, "cache": "hit", "synth_ms": 2.0},
            {"text": "Uncached sentence.", "voice": "friday", "ms": 700.0, "cache": "miss", "synth_ms": 700.0},
        ]
        report = vb.compute_report(rows, tts_rows, 7, 1)
        self.assertEqual(report["total_trials"], 3)
        self.assertEqual(report["passed"], 2)
        self.assertEqual(report["wrong_actions"], 1)
        self.assertEqual(report["by_agent"]["jarvis"]["stop"]["median_ms"], 80.0)
        self.assertEqual(report["tts_cache_hit"]["median_ms"], 2.0)
        self.assertEqual(report["tts_cache_miss"]["median_ms"], 700.0)
        self.assertEqual(vb.nearest_rank_p95([10, 20, 30, 40, 50]), 50)


if __name__ == "__main__":
    unittest.main()
