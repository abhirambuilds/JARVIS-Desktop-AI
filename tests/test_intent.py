"""Phase 06 automated intent test suite (130+ meaningful text-parsing & safety cases)."""

import json
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from pydantic import ValidationError

from desktop_actions import DesktopActions
from intent import (
    ConversationContext,
    StructuredIntent,
    execute_intent,
    recognize_intent,
    recognize_intent_with_model,
    validate_intent,
)


class IntentRecognitionTests(unittest.TestCase):
    def test_120_plus_intent_corpus(self):
        # (input, expected_type, expected_app, expected_action)
        corpus = [
            # --- Open / conversational / Indian English variations (24) ---
            ("Open WhatsApp", "app_control", "WhatsApp", "open"),
            ("Can you open WhatsApp?", "app_control", "WhatsApp", "open"),
            ("Could you please bring up WhatsApp?", "app_control", "WhatsApp", "open"),
            ("I want to use WhatsApp", "app_control", "WhatsApp", "open"),
            ("Launch my WhatsApp", "app_control", "WhatsApp", "open"),
            ("Jarvis, get WhatsApp for me", "app_control", "WhatsApp", "open"),
            ("Hey Friday, kindly open Gmail", "app_control", "Gmail", "open"),
            ("Please open WhatsApp yaar", "app_control", "WhatsApp", "open"),
            ("I'd like to use Chrome", "app_control", "Chrome", "open"),
            ("I need Calculator", "app_control", "Calculator", "open"),
            ("Let me check my mail", "app_control", "Gmail", "open"),
            ("Let's use VS Code", "app_control", "VS Code", "open"),
            ("Pull up Calculator", "app_control", "Calculator", "open"),
            ("Pop open Notepad", "app_control", "Notepad", "open"),
            ("Fire up VS Code", "app_control", "VS Code", "open"),
            ("Start up Paint", "app_control", "Paint", "open"),
            ("Hop over to GitHub", "app_control", "GitHub", "open"),
            ("Take me to YouTube", "app_control", "YouTube", "open"),
            ("Put on Spotify", "app_control", "Spotify", "open"),
            ("Bring back Calculator", "app_control", "Calculator", "open"),
            ("Open MS Word", "app_control", "Word", "open"),
            ("Open MS Excel", "app_control", "Excel", "open"),
            ("Open MS PowerPoint", "app_control", "PowerPoint", "open"),
            ("Open study material", "app_control", "Study material", "open"),
            # --- Close / focus / window controls (16) ---
            ("Close Calculator", "app_control", "Calculator", "close"),
            ("Please close Notepad", "app_control", "Notepad", "close"),
            ("Can you close out Chrome?", "app_control", "Chrome", "close"),
            ("Shut Notepad", "app_control", "Notepad", "close"),
            ("Turn off Calculator", "app_control", "Calculator", "close"),
            ("Exit Edge", "app_control", "Edge", "close"),
            ("Switch back to Chrome", "app_control", "Chrome", "focus"),
            ("Focus on VS Code", "app_control", "VS Code", "focus"),
            ("Go back to Gmail", "app_control", "Gmail", "focus"),
            ("Return to ChatGPT", "app_control", "ChatGPT", "focus"),
            ("Minimize Calculator", "app_control", "Calculator", "minimize"),
            ("Minimise Notepad", "app_control", "Notepad", "minimize"),
            ("Maximize Chrome", "app_control", "Chrome", "maximize"),
            ("Expand VS Code", "app_control", "VS Code", "maximize"),
            ("Restore Calculator", "app_control", "Calculator", "restore"),
            ("Unminimize Notepad", "app_control", "Notepad", "restore"),
            # --- Multi-app batch commands (6) ---
            ("Open Calculator and Notepad", "batch_app_control", None, "open"),
            ("Please open Word and Excel", "batch_app_control", None, "open"),
            ("Close Calculator and Notepad", "batch_app_control", None, "close"),
            ("Minimize Chrome and Edge", "batch_app_control", None, "minimize"),
            ("Maximize Word and PowerPoint", "batch_app_control", None, "maximize"),
            ("Restore Calculator and Paint", "batch_app_control", None, "restore"),
            # --- Searches (10) ---
            ("Search Google for Kirchhoff's laws", "search", "Google", "search"),
            ("Google C++ templates", "search", "Google", "search"),
            ("Look up quantum computing on Google", "search", "Google", "search"),
            ("Search YouTube for engineering mathematics", "search", "YouTube", "search"),
            ("Find on YouTube linear algebra", "search", "YouTube", "search"),
            ("Open Chrome and search Google for 2.5 + 1", "search", "Google", "search"),
            ("Search", "clarify", "Google", "search"),
            ("Search Google", "clarify", "Google", "search"),
            ("Search YouTube", "clarify", "YouTube", "search"),
            ("Search Google for password: fake-secret", "clarify", "Google", "search"),
            # --- Camera / Entity Halo Mode (12) ---
            ("Activate Halo Desk", "camera_control", None, "halo"),
            ("Activate Hallow Mode", "camera_control", None, "halo"),
            ("Entity mode", "camera_control", None, "halo"),
            ("Can you turn on the camera?", "camera_control", None, "camOn"),
            ("Activate cam", "camera_control", None, "camOn"),
            ("Put on Halo Desk", "camera_control", None, "halo"),
            ("Start holo desk", "camera_control", None, "halo"),
            ("Normal mode", "camera_control", None, "normal"),
            ("Camera off", "camera_control", None, "camOff"),
            ("Deactivate Halo Desk", "camera_control", None, "normal"),
            ("Hide preview", "camera_control", None, "noPreview"),
            ("Show camera preview", "camera_control", None, "preview"),
            ("Retry camera", "camera_control", None, "retry"),
            # --- Voice & lifecycle commands (12) ---
            ("Go to sleep", "voice_control", None, "sleep"),
            ("Standby", "voice_control", None, "sleep"),
            ("Mute microphone", "voice_control", None, "mute"),
            ("Turn off the mic", "voice_control", None, "mute"),
            ("Background mode", "voice_control", None, "hide"),
            ("Hide Jarvis", "voice_control", None, "hide"),
            ("Stop speaking", "voice_control", None, "stop"),
            ("Stop, Friday", "voice_control", None, "stop"),
            ("Jarvis, switch off", "voice_control", None, "quit"),
            ("Skip opening", "voice_control", None, "skip"),
            ("Show me all available commands", "voice_control", None, "guide"),
            ("Hide commands", "voice_control", None, "dismiss"),
            # --- Media controls (8) ---
            ("Volume up", "media_control", None, "volume up"),
            ("Increase volume", "media_control", None, "increase volume"),
            ("Turn down the volume", "media_control", None, "turn down the volume"),
            ("Mute audio", "media_control", None, "mute audio"),
            ("Unmute", "media_control", None, "unmute"),
            ("Play pause", "media_control", None, "play pause"),
            ("Next song", "media_control", None, "next song"),
            ("Previous track", "media_control", None, "previous track"),
            # --- System info: clock, calendar, math, realtime guard (10) ---
            ("What time is it?", "system_info", None, "clock"),
            ("What is today's date?", "system_info", None, "clock"),
            ("What is today is day?", "system_info", None, "clock"),
            ("What is tomorrow's date?", "system_info", None, "clock"),
            ("What was yesterday's date?", "system_info", None, "clock"),
            ("What is next month?", "system_info", None, "clock"),
            ("What is 2.5 + 1?", "system_info", None, "math"),
            ("What is 12 percent of 250?", "system_info", None, "math"),
            ("What is the weather today?", "system_info", None, "unsupported_realtime"),
            ("What is the latest news?", "system_info", None, "unsupported_realtime"),
            # --- Incomplete / ambiguous / unsafe (12) ---
            ("Open the app.", "clarify", None, "open"),
            ("Open something", "clarify", None, "open"),
            ("Launch it", "clarify", None, "open"),
            ("Open", "clarify", None, "open"),
            ("Close that.", "clarify", None, "close"),
            ("Close this window", "clarify", None, "close"),
            ("Minimize that", "clarify", None, "minimize"),
            ("Maximize it", "clarify", None, "maximize"),
            ("Open code", "clarify", None, "open"),
            ("Open messages", "clarify", None, "open"),
            ("Delete my files", "clarify", None, None),
            ("Shut down Windows", "clarify", None, None),
            # --- Negation (10) ---
            ("Don't open WhatsApp", "negated", None, None),
            ("Do not close Calculator", "negated", None, None),
            ("Never activate Halo Desk", "negated", None, None),
            ("Please don't launch Chrome", "negated", None, None),
            ("I don't want to open YouTube", "negated", None, None),
            ("Don't mute the microphone", "negated", None, None),
            ("Actually, don't open it", "negated", None, None),
            ("No, don't search Google for that", "negated", None, None),
            ("Don't turn off Notepad", "negated", None, None),
            ("Do not switch off Jarvis", "negated", None, None),
            # --- Questions about commands (8) ---
            ("How do I close Chrome?", "question", None, None),
            ("Can you explain how to open WhatsApp?", "question", None, None),
            ("What does activate Halo Desk do?", "question", None, None),
            ("What command opens Calculator?", "question", None, None),
            ("Tell me how to search YouTube", "question", None, None),
            ("Is it possible to minimize VS Code?", "question", None, None),
            ("Why should I use background mode?", "question", None, None),
            ("Explain how to close Gmail", "question", None, None),
            # --- General unrelated questions (6) ---
            ("Why does the moon have phases?", "question", None, None),
            ("What is time complexity?", "question", None, None),
            ("Explain Kirchhoff's current law", "question", None, None),
            ("Who invented the transistor?", "question", None, None),
            ("What is the capital of India?", "question", None, None),
            ("I want to learn physics today", "question", None, None),
            # --- Spoken approvals / cancels (4) ---
            ("Yes, confirm", "approval", None, "confirm"),
            ("Go ahead", "approval", None, "confirm"),
            ("Cancel", "cancel", None, "cancel"),
            ("Never mind", "cancel", None, "cancel"),
        ]
        self.assertGreaterEqual(len(corpus), 120)
        passed = 0
        started = time.perf_counter()
        failures = []
        for text, exp_type, exp_app, exp_action in corpus:
            got = recognize_intent(text)
            ok = (got.intent_type == exp_type and got.application == exp_app and got.action == exp_action)
            if ok:
                passed += 1
            else:
                failures.append((text, (exp_type, exp_app, exp_action), (got.intent_type, got.application, got.action)))
        elapsed_ms = (time.perf_counter() - started) * 1000
        # All deterministic corpus cases should pass 100%.
        self.assertEqual(failures, [], f"Passed {passed}/{len(corpus)} in {elapsed_ms:.1f}ms. Failures: {failures}")

    def test_search_query_preserves_symbols_and_casing(self):
        got = recognize_intent("Search Google for C++ & RLC circuits #2")
        self.assertEqual(got.intent_type, "search")
        self.assertEqual(got.application, "Google")
        self.assertEqual(got.parameters["query"], "C++ & RLC circuits #2")

    def test_corrections_use_conversation_context(self):
        ctx = ConversationContext()
        desktop = DesktopActions()
        first = recognize_intent("Open Chrome", ctx)
        self.assertEqual((first.intent_type, first.application, first.action), ("app_control", "Chrome", "open"))
        execute_intent(first, desktop, preview=True, context=ctx)

        second = recognize_intent("Sorry, I meant Edge", ctx)
        self.assertEqual(second.intent_type, "correction")
        self.assertEqual(second.application, "Edge")
        self.assertEqual(second.action, "open")
        self.assertEqual(second.parameters["replaced_application"], "Chrome")
        self.assertEqual(execute_intent(second, desktop, preview=True, context=ctx)["message"], "Preview only. Open Edge.")

        # Action correction on the previous app (close requires confirmation).
        third = recognize_intent("Actually, close it", ctx)
        self.assertEqual(third.intent_type, "correction")
        self.assertEqual(third.application, "Edge")
        self.assertEqual(third.action, "close")
        self.assertTrue(third.requires_confirmation)

        # Search query correction.
        search = recognize_intent("Search Google for calculus", ctx)
        execute_intent(search, desktop, preview=True, context=ctx)
        corr_search = recognize_intent("No, I meant linear algebra", ctx)
        self.assertEqual(corr_search.intent_type, "correction")
        self.assertEqual(corr_search.application, "Google")
        self.assertEqual(corr_search.parameters["query"], "linear algebra")

    def test_untrusted_sources_are_blocked_by_firewall(self):
        desktop = DesktopActions()
        for source in ("model_output", "document", "webpage"):
            for cmd in ("Open WhatsApp", "Close Calculator", "Jarvis, switch off", "Yes, confirm"):
                with self.subTest(source=source, cmd=cmd):
                    intent = recognize_intent(cmd, source=source)
                    self.assertEqual(intent.intent_type, "ignored")
                    self.assertEqual(intent.parser, "firewall")
                    self.assertEqual(intent.confidence, 0.0)
                    result = execute_intent(intent, desktop, preview=True)
                    self.assertEqual(result["kind"], "ignored")

        # Defense in depth: validate_intent also blocks forged StructuredIntent objects.
        forged = StructuredIntent(
            intent_type="app_control", application="WhatsApp", action="open",
            confidence=1.0, source="webpage",
        )
        ok, _ = validate_intent(forged)
        self.assertFalse(ok)

    def test_pending_confirmation_and_cancel(self):
        ctx = ConversationContext()
        desktop = DesktopActions()
        quit_intent = recognize_intent("Jarvis, switch off", ctx)
        self.assertTrue(quit_intent.requires_confirmation)
        res = execute_intent(quit_intent, desktop, preview=True, context=ctx)
        self.assertEqual(res["kind"], "confirm")
        cancel_res = execute_intent(recognize_intent("Cancel", ctx), desktop, preview=True, context=ctx)
        self.assertEqual(cancel_res["kind"], "cancelled")
        self.assertIsNone(ctx.pending_confirmation)

    def test_schema_rejects_extra_fields_and_shell_injection(self):
        with self.assertRaises(ValidationError):
            StructuredIntent.model_validate({
                "intent_type": "app_control", "application": "Calculator", "action": "open",
                "confidence": 0.9, "shell": "rm -rf /",
            })
        bad = StructuredIntent(intent_type="app_control", application="powershell.exe", action="open", confidence=0.9)
        ok, _ = validate_intent(bad)
        self.assertFalse(ok)

    def test_negation_and_meta_question_never_launch(self):
        desktop = DesktopActions()
        with patch("desktop_actions.launch") as run:
            self.assertEqual(execute_intent(recognize_intent("Don't open WhatsApp"), desktop, False)["kind"], "negated")
            self.assertEqual(execute_intent(recognize_intent("How do I close Chrome?"), desktop, False)["kind"], "question")
            self.assertEqual(execute_intent(recognize_intent("Open the app"), desktop, False)["kind"], "clarify")
            self.assertEqual(execute_intent(recognize_intent("Close that"), desktop, False)["kind"], "clarify")
            run.assert_not_called()

    def test_fuzzy_phonetic_prediction_and_destructive_safety(self):
        # Non-destructive misheard/Indian English commands recover automatically.
        for phrase, expected_app in [
            ("Open calulator", "Calculator"),
            ("Open whats up", "WhatsApp"),
            ("Open crome", "Chrome"),
            ("Open youtoob", "YouTube"),
            ("Open noteped", "Notepad"),
            ("Open gemail", "Gmail"),
        ]:
            with self.subTest(phrase=phrase):
                got = recognize_intent(phrase)
                self.assertEqual(got.intent_type, "app_control", (phrase, got))
                self.assertEqual(got.application, expected_app, (phrase, got))
                self.assertEqual(got.action, "open", (phrase, got))

        # Destructive fuzzy guesses MUST clarify instead of silently closing an app.
        closing = recognize_intent("Close calulator")
        self.assertEqual(closing.intent_type, "clarify")
        self.assertTrue(closing.requires_clarification)
        self.assertIn("Calculator", closing.clarification)

        # Ordinary statements must never be hijacked by fuzzy matching.
        self.assertEqual(recognize_intent("I want to sleep").intent_type, "question")
        self.assertEqual(recognize_intent("Start a timer for study").intent_type, "question")


class ModelIntentFallbackTests(unittest.IsolatedAsyncioTestCase):
    async def test_model_fallback_accepts_valid_intent_and_rejects_unlisted_app(self):
        def valid_ollama(_req):
            payload = {
                "intent_type": "app_control",
                "application": "Calculator",
                "action": "open",
                "query": None,
                "confidence": 0.84,
                "requires_clarification": False,
                "clarification": "",
            }
            return httpx.Response(200, json={"message": {"content": json.dumps(payload)}})

        async with httpx.AsyncClient(base_url="http://localhost", transport=httpx.MockTransport(valid_ollama)) as client:
            intent = await recognize_intent_with_model("I need to crunch some numbers", SimpleNamespace(model={}, client=client))
            self.assertEqual((intent.intent_type, intent.application, intent.action, intent.parser),
                             ("app_control", "Calculator", "open", "local_model"))

        def bad_ollama(_req):
            payload = {
                "intent_type": "app_control",
                "application": "cmd.exe",
                "action": "open",
                "query": None,
                "confidence": 0.99,
                "requires_clarification": False,
                "clarification": "",
            }
            return httpx.Response(200, json={"message": {"content": json.dumps(payload)}})

        async with httpx.AsyncClient(base_url="http://localhost", transport=httpx.MockTransport(bad_ollama)) as client:
            intent = await recognize_intent_with_model("Run a shell", SimpleNamespace(model={}, client=client))
            self.assertEqual(intent.intent_type, "clarify")
            self.assertTrue(intent.requires_clarification)
