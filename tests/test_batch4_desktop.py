"""Prompts 031-040 — Registry symmetry, compound Oxford-comma commands, search encoding, dictation isolation."""
from pathlib import Path
import sys
import unittest
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import desktop_actions as da
import input_actions as ia


class Batch4DesktopTests(unittest.TestCase):
    def test_compound_oxford_comma_dedupe_and_no_partial_execution(self):
        desk = da.DesktopActions()
        r = desk.run("Now, Open Calculator, Notepad, and Chrome.", preview=True)
        self.assertEqual(r["kind"], "batch")
        self.assertIn("Calculator", r["message"])
        self.assertIn("Notepad", r["message"])
        self.assertIn("Chrome", r["message"])

        dedup = desk.run("Open Calculator and Calculator", preview=True)
        self.assertEqual(dedup["kind"], "batch")
        self.assertEqual(dedup["message"].count("Calculator"), 1)

        mixed = desk.run("Open Calculator and FakeUnknownApp", preview=True)
        self.assertEqual(mixed["kind"], "clarify")
        self.assertIn("No apps were changed", mixed["message"])

    def test_ten_daily_workflows_open_close_symmetry(self):
        desk = da.DesktopActions()
        daily = (
            "Google", "Chrome", "ChatGPT", "Claude", "WhatsApp",
            "Gmail", "YouTube", "Notepad", "Calculator", "File Explorer",
        )
        for app_name in daily:
            for verb in ("open", "close", "minimize", "maximize", "restore", "focus"):
                res = desk.run(f"{verb} {app_name}", preview=True)
                self.assertEqual(res["kind"], "preview", f"{verb} {app_name}: {res}")
                self.assertEqual(res["target"], app_name)
                self.assertEqual(res["verb"], verb)

    def test_search_encoding_unicode_symbols_and_provider_words(self):
        for q, provider, expected_host in (
            ("search Google for C++ templates", "Google", "www.google.com"),
            ("search Google for C# async", "Google", "www.google.com"),
            ("search Google for Ohm's law Ω", "Google", "www.google.com"),
            ("electrical vehicles on Google", "Google", "www.google.com"),
            ("search YouTube for electric vehicles", "YouTube", "www.youtube.com"),
            ("search for \"PID controller\" on YouTube", "YouTube", "www.youtube.com"),
        ):
            cmd = da.parse_command(q)
            self.assertIsNotNone(cmd, q)
            self.assertEqual(cmd.target.name, provider, q)
            url = da.destination(cmd)
            parsed = urlparse(url)
            self.assertEqual(parsed.netloc, expected_host)
            qs = parse_qs(parsed.query)
            param = "search_query" if provider == "YouTube" else "q"
            self.assertEqual(qs[param][0], cmd.query)
        # Sensitive queries blocked before URL construction.
        blocked = da.parse_command("search Google for api_key=sk-1234567890abcdef")
        self.assertTrue(blocked.clarification)
        # Cross-provider ambiguity must not put "search Google for..." literally into YouTube.
        cross = da.parse_command("search Google for solar panels on YouTube")
        self.assertEqual(cross.target.name, "Google")

    def test_input_allowlist_has_100_plus_distinct_actions_and_dictation_stays_literal(self):
        actions = ia.available_actions()
        self.assertGreaterEqual(len(actions), 100)
        # Distinct action specs counted separately from synonym aliases.
        distinct_specs = {spec.name for _, spec in ia._SPECS}
        self.assertGreaterEqual(len(distinct_specs), 70)
        res = ia.execute_input_action("write in Notepad: close calculator and open chrome", preview=True)
        self.assertIsNotNone(res)
        self.assertIn("close calculator and open chrome", res["message"])
        # No alias conflicts across desk targets.
        seen = {}
        for target in da.TARGETS:
            for alias in target.aliases:
                self.assertNotIn(alias, seen, f"Conflicting alias {alias!r}")
                seen[alias] = target.name


if __name__ == "__main__":
    unittest.main()
