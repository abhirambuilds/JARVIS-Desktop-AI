"""Regression tests for live user feedback fixes (April/Dec 2026)."""

import struct
import unittest
import zlib

from approval import ApprovalEngine, classify_decision_phrase
from desktop_actions import parse_command
from input_actions import INPUT_ALIASES, alias_count, available_actions, execute_input_action, match_input_action
from intent import ConversationContext, recognize_intent
from study_vision import validate_crop


def _tiny_png(width: int, height: int) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\x00\x00\x00" * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


class LiveFeedbackTests(unittest.TestCase):
    def test_leading_filler_batch_command(self):
        intent = recognize_intent("Now, Open Calculator and Notepad.")
        self.assertEqual(intent.intent_type, "batch_app_control")
        self.assertEqual(intent.action, "open")
        self.assertEqual(intent.parameters["targets"], "Calculator,Notepad")

    def test_trailing_vocative_not_treated_as_app(self):
        for phrase in ("Close YouTube, Friday.", "Close YouTube Friday", "Open Notepad, Jarvis."):
            intent = recognize_intent(phrase)
            self.assertEqual(intent.intent_type, "app_control", phrase)
            self.assertNotIn("Friday", intent.application or "")
            self.assertNotIn("Jarvis", intent.application or "")
        self.assertEqual(recognize_intent("Close YouTube, Friday.").action, "close")
        self.assertEqual(recognize_intent("Close YouTube, Friday.").application, "YouTube")

    def test_trailing_search_strips_destination(self):
        cases = [
            ("electrical vehicles on Google", "Google", "electrical vehicles"),
            ("search electrical vehicles on Google", "Google", "electrical vehicles"),
            ("electric vehicles in Google", "Google", "electric vehicles"),
            ("engineering math on YouTube", "YouTube", "engineering math"),
            ("search circuit theory on YouTube", "YouTube", "circuit theory"),
        ]
        for spoken, dest, expected_query in cases:
            intent = recognize_intent(spoken)
            self.assertEqual(intent.intent_type, "search", spoken)
            self.assertEqual(intent.application, dest, spoken)
            self.assertEqual(intent.parameters["query"], expected_query, spoken)
            parsed = parse_command(spoken)
            self.assertIsNotNone(parsed, spoken)
            self.assertEqual(parsed.query, expected_query, spoken)

    def test_fullscreen_and_photo_intents(self):
        self.assertEqual(recognize_intent("full screen").action, "fullscreen")
        self.assertEqual(recognize_intent("make screen full screen").action, "fullscreen")
        self.assertEqual(recognize_intent("remove full screen").action, "exitFullscreen")
        self.assertEqual(recognize_intent("exit full screen").action, "exitFullscreen")
        self.assertEqual(recognize_intent("take a photo of me").action, "takePhoto")
        self.assertEqual(recognize_intent("take a selfie").action, "takePhoto")
        self.assertEqual(recognize_intent("click a photo").action, "takePhoto")

    def test_approval_variants(self):
        phrases = [
            "yes confirm", "Yes, confirm.", "yes confirm it", "yes confirmed",
            "yeah confirm", "yep confirm", "ok confirm", "okay confirm",
            "confirm yes", "yes please confirm", "uh yes confirm", "sure confirm",
        ]
        for phrase in phrases:
            intent = recognize_intent(phrase)
            self.assertEqual(intent.intent_type, "approval", phrase)
            kind, _, _ = classify_decision_phrase(phrase)
            self.assertEqual(kind, "approve", phrase)

        # Ensure ambiguous phrases do NOT approve.
        for bad in ("yes maybe", "wait what", "tell me more", "hello"):
            kind, _, _ = classify_decision_phrase(bad)
            self.assertEqual(kind, "ambiguous", bad)

        engine = ApprovalEngine(ttl_seconds=60.0)
        ticket = engine.request("email_draft", "Gmail", {"recipient": "a@b.com", "subject": "Hi", "content": "Test"}, "Send?")
        # Ambiguous input must keep ticket pending.
        res_amb = engine.respond("hmm maybe", expected_id=ticket.id)
        self.assertEqual(res_amb.outcome, "ambiguous")
        self.assertIsNotNone(engine.current())
        # "yes confirm" approves strictly once.
        res_ok = engine.respond("yes confirm", expected_id=ticket.id)
        self.assertEqual(res_ok.outcome, "approved")
        self.assertIsNone(engine.current())

    def test_pronouns_across_multiple_apps(self):
        for app_name in ("Chrome", "VS Code", "Notepad", "WhatsApp", "Word", "Spotify"):
            ctx = ConversationContext()
            ctx.memory.record_action("app_control", app_name, "open", "", "succeeded", f"Opening {app_name}.")
            for phrase, verb in (
                ("minimize it", "minimize"),
                ("bring it back", "restore"),
                ("maximize that", "maximize"),
                ("close it", "close"),
            ):
                resolved = recognize_intent(phrase, ctx)
                self.assertEqual(resolved.intent_type, "app_control", f"{app_name}: {phrase}")
                self.assertEqual(resolved.application, app_name, f"{app_name}: {phrase}")
                self.assertEqual(resolved.action, verb, f"{app_name}: {phrase}")

        ctx2 = ConversationContext()
        ctx2.memory.record_action("app_control", "Chrome", "open", "", "succeeded", "Opening Chrome.")
        ctx2.memory.record_action("app_control", "Notepad", "open", "", "succeeded", "Opening Notepad.")
        self.assertEqual(recognize_intent("close the first one", ctx2).application, "Chrome")
        self.assertEqual(recognize_intent("minimize the previous one", ctx2).application, "Chrome")

    def test_input_actions_library_and_dictation(self):
        self.assertGreaterEqual(alias_count(), 150)
        self.assertGreaterEqual(len(available_actions()), 65)
        for phrase, expected_name in (
            ("scroll down", "scroll_down"),
            ("scroll down it", "scroll_down"),
            ("scroll up", "scroll_up"),
            ("scroll to top", "scroll_top"),
            ("copy", "copy"),
            ("paste", "paste"),
            ("undo", "undo"),
            ("redo", "redo"),
            ("save", "save"),
            ("new tab", "new_tab"),
            ("close tab", "close_tab"),
            ("reopen tab", "reopen_tab"),
            ("zoom in", "zoom_in"),
            ("zoom out", "zoom_out"),
            ("press enter", "enter"),
            ("alt tab", "alt_tab"),
            ("take screenshot", "snip"),
        ):
            match = match_input_action(phrase)
            self.assertIsNotNone(match, phrase)
            self.assertEqual(match[0], "action", phrase)
            self.assertEqual(match[1].name, expected_name, phrase)

        # Preview mode never fires real SendInput.
        prev = execute_input_action("scroll down", preview=True)
        self.assertEqual(prev["kind"], "preview")

        # Explicit dictation works & strips window context.
        d1 = match_input_action("type Hello world 123")
        self.assertEqual(d1, ("type", "Hello world 123"))
        d2 = match_input_action("write in notepad: Meeting at 5 PM")
        self.assertEqual(d2, ("type", "Meeting at 5 PM"))
        p_dict = execute_input_action("type Hello Notepad", preview=True)
        self.assertEqual(p_dict["kind"], "preview")
        self.assertIn("Hello Notepad", p_dict["message"])

        # Never hijack emails, WhatsApp, or code generation prompts as raw keystrokes.
        for blocked in ("write an email", "write a new email", "write a whatsapp message", "write python code for sorting"):
            self.assertIsNone(match_input_action(blocked), blocked)

        self.assertIn("scroll down", INPUT_ALIASES)

    def test_validate_crop_accepts_full_screen_png(self):
        png = _tiny_png(1280, 720)
        encoded = validate_crop(png)
        self.assertTrue(len(encoded) > 10)
        with self.assertRaises(ValueError):
            validate_crop(_tiny_png(3000, 2000))


if __name__ == "__main__":
    unittest.main()
