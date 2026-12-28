"""Phase 06 short-term SessionMemory and multi-turn follow-up tests."""

import threading
import unittest

from desktop_actions import DesktopActions
from intent import ConversationContext, execute_intent, recognize_intent
from session_memory import MAX_ACTIONS, MAX_CONTEXT_CHARS, MAX_TURNS, SessionMemory


class FakeClock:
    def __init__(self, start=100.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class SessionMemoryTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.memory = SessionMemory(ttl_seconds=180.0, approval_ttl_seconds=60.0, clock=self.clock)
        self.ctx = ConversationContext(memory=self.memory)
        self.desktop = DesktopActions()

    def run_turn(self, text, preview=True):
        intent = recognize_intent(text, self.ctx)
        result = execute_intent(intent, self.desktop, preview=preview, context=self.ctx)
        return intent, result

    def test_example_1_calculator_pronoun_lifecycle(self):
        i1, r1 = self.run_turn("Open Calculator")
        self.assertEqual((i1.application, i1.action, r1["message"]), ("Calculator", "open", "Preview only. Open Calculator."))
        self.assertEqual(self.memory.last_confirmed_app, "Calculator")

        i2, r2 = self.run_turn("Minimize it")
        self.assertEqual((i2.application, i2.action, r2["message"]), ("Calculator", "minimize", "Preview only. Minimize Calculator."))

        i3, r3 = self.run_turn("Bring it back")
        self.assertEqual((i3.application, i3.action, r3["message"]), ("Calculator", "restore", "Preview only. Restore Calculator."))

        i4, r4 = self.run_turn("Close it")
        self.assertEqual((i4.application, i4.action, r4["message"]), ("Calculator", "close", "Preview only. Close Calculator."))
        self.assertIsNone(self.memory.last_confirmed_app)

    def test_example_2_cross_destination_search_followup(self):
        i1, r1 = self.run_turn("Search Google for electric vehicles")
        self.assertEqual((i1.intent_type, i1.application, i1.parameters["query"]), ("search", "Google", "electric vehicles"))
        self.assertIn("electric vehicles", r1["message"])

        i2, r2 = self.run_turn("Search the same thing on YouTube")
        self.assertEqual((i2.intent_type, i2.application, i2.parameters["query"]), ("search", "YouTube", "electric vehicles"))
        self.assertIn("Search YouTube", r2["message"])
        self.assertIn("electric vehicles", r2["message"])

    def test_example_3_educational_followups_and_repeat(self):
        self.memory.record_qa("Explain Ohm's law.", "Ohm's law states that V equals I times R.", "jarvis")

        for phrase, kind in (
            ("Explain it more simply", "simplify"),
            ("Explain that again", "explain_again"),
            ("Give me an example", "example"),
            ("What about a numerical problem?", "numerical"),
            ("Continue", "continue"),
        ):
            with self.subTest(phrase=phrase):
                intent, res = self.run_turn(phrase)
                self.assertEqual(intent.intent_type, "question")
                self.assertEqual(intent.parameters["followup"], kind)
                self.assertIn("Ohm's law", res["contextPrompt"])
                self.assertLessEqual(len(res["contextPrompt"]), MAX_CONTEXT_CHARS + 120)

        _, repeat_res = self.run_turn("Repeat your answer")
        self.assertEqual(repeat_res["kind"], "memory")
        self.assertIn("V equals I times R", repeat_res["message"])

    def test_example_4_open_two_apps_close_first_one(self):
        self.run_turn("Open Chrome")
        self.run_turn("Open Calculator")
        self.assertEqual(self.memory.open_app_history, ["Chrome", "Calculator"])

        intent, res = self.run_turn("Close the first one")
        self.assertEqual((intent.intent_type, intent.application, intent.action), ("app_control", "Chrome", "close"))
        self.assertEqual(res["message"], "Preview only. Close Chrome.")
        self.assertEqual(self.memory.open_app_history, ["Calculator"])

    def test_ambiguous_ordinal_clarifies_when_history_insufficient(self):
        self.run_turn("Open Chrome")
        intent, res = self.run_turn("Close the first one")
        self.assertEqual(intent.intent_type, "clarify")
        self.assertTrue(intent.requires_clarification)
        self.assertEqual(res["kind"], "clarify")

    def test_failed_action_does_not_become_confirmed_app(self):
        self.memory.record_action("app_control", "Chrome", "open", status="succeeded", message="Opening Chrome.")
        self.memory.record_action("app_control", "Notepad", "open", status="failed", message="Notepad was not found.")
        self.assertEqual(self.memory.last_confirmed_app, "Chrome")
        self.assertEqual(self.memory.last_requested_app, "Notepad")

        resolved, reason = self.memory.resolve_app_reference("it")
        self.assertIsNone(resolved)
        self.assertIn("failed", reason.lower())

    def test_do_it_again_and_go_back(self):
        self.run_turn("Open Chrome")
        self.run_turn("Open Calculator")
        intent_back, res_back = self.run_turn("Go back")
        self.assertEqual((intent_back.application, intent_back.action), ("Chrome", "focus"))
        self.assertEqual(res_back["message"], "Preview only. Focus Chrome.")

        intent_again, res_again = self.run_turn("Do it again")
        self.assertEqual((intent_again.application, intent_again.action), ("Chrome", "focus"))
        self.assertEqual(res_again["message"], "Preview only. Focus Chrome.")

        # Close must NOT be replayed automatically by "do it again".
        self.run_turn("Close Chrome")
        intent_after_close, _ = self.run_turn("Do it again")
        self.assertNotEqual(intent_after_close.action, "close")

        # Empty context with "go back" in halo mode exits Halo Desk.
        self.memory.clear()
        self.memory.set_workspace_mode("halo")
        intent_halo, _ = self.run_turn("Go back")
        self.assertEqual((intent_halo.intent_type, intent_halo.action), ("camera_control", "normal"))

    def test_memory_commands_forget_summary_clear(self):
        self.memory.record_qa("Explain Faraday's law.", "A changing magnetic flux induces an EMF.")
        self.run_turn("Search Google for transformers")
        _, summary = self.run_turn("What were we talking about?")
        self.assertIn("Faraday", summary["message"])
        self.assertIn("transformers", summary["message"])

        _, forgot = self.run_turn("Forget that")
        self.assertEqual(forgot["message"], "Okay, I forgot that.")
        self.assertIsNone(self.memory.last_search_topic)

        _, cleared = self.run_turn("Clear conversation")
        self.assertIn("cleared", cleared["message"].lower())
        self.assertEqual(self.memory.snapshot()["turnCount"], 0)
        self.assertEqual(self.memory.snapshot()["actionCount"], 0)
        _, empty_summary = self.run_turn("What were we talking about?")
        self.assertIn("haven't started", empty_summary["message"].lower())

    def test_expiration_and_stale_approval_protection(self):
        self.run_turn("Open Calculator")
        self.run_turn("Jarvis, switch off")
        self.assertTrue(self.memory.snapshot()["hasPendingApproval"])

        # Advance past approval TTL (60 s) but inside conversation TTL (180 s).
        self.clock.advance(65)
        self.assertIsNone(self.memory.pop_pending_approval())
        self.assertEqual(self.memory.last_confirmed_app, "Calculator")

        # Advance past general context TTL (180 s).
        self.clock.advance(190)
        intent, _ = self.run_turn("Close it")
        self.assertEqual(intent.intent_type, "clarify")

    def test_agent_switch_drops_pending_approval_and_preserves_identity(self):
        self.memory.set_speaker("jarvis")
        self.memory.set_pending_approval({"intent_type": "voice_control", "action": "quit"})
        self.memory.set_speaker("friday")
        self.assertEqual(self.memory.speaker, "friday")
        self.assertFalse(self.memory.snapshot()["hasPendingApproval"])

    def test_cancel_clears_pending_approval(self):
        self.run_turn("Jarvis, switch off")
        _, cancelled = self.run_turn("Cancel")
        self.assertEqual(cancelled["kind"], "cancelled")
        self.assertFalse(self.memory.snapshot()["hasPendingApproval"])

    def test_bounded_history_and_thread_safety(self):
        for i in range(25):
            self.memory.record_qa(f"Question {i}?", f"Answer {i} " * 20)
            self.memory.record_action("app_control", "Calculator", "open", status="succeeded")
        self.assertLessEqual(len(self.memory.turns), MAX_TURNS)
        self.assertLessEqual(len(self.memory.recent_actions), MAX_ACTIONS)
        self.assertLessEqual(len(self.memory.build_local_prompt_context("Explain")), MAX_CONTEXT_CHARS + 60)

        errors = []

        def worker(idx):
            try:
                for j in range(50):
                    self.memory.record_turn("user", f"w{idx} msg {j}")
                    self.memory.record_action("app_control", "Chrome" if j % 2 else "Edge", "open", status="succeeded")
                    self.memory.resolve_app_reference("it")
                    if j % 17 == 0:
                        self.memory.forget_last()
                    self.memory.snapshot()
            except Exception as exc:
                errors.append(exc)

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
