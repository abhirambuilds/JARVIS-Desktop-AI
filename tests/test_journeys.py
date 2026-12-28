"""End-to-end multi-step integration journeys (A–I) using simulated/previewed actions."""

import datetime as dt
import unittest
import numpy as np

from approval import ApprovalEngine
from command_speech import contains_speech
from desktop_actions import DesktopActions
from intent import ConversationContext, execute_intent, recognize_intent
from routing import clock_reply
from session_memory import SessionMemory
from voice import VOICES


class UserJourneyTests(unittest.TestCase):
    def setUp(self):
        self.memory = SessionMemory()
        self.ctx = ConversationContext(memory=self.memory)
        self.desktop = DesktopActions()
        self.approvals = ApprovalEngine()

    def step(self, text, preview=True):
        intent = recognize_intent(text, self.ctx)
        result = execute_intent(intent, self.desktop, preview=preview, context=self.ctx)
        return intent, result

    def test_journey_a_jarvis_clock_calculator_lifecycle(self):
        self.memory.set_speaker("jarvis")
        self.assertEqual(recognize_intent("Jarvis wake up", self.ctx).action, "wake")
        i_date, r_date = self.step("What is today's date?")
        today = dt.datetime.now().strftime("%A, %B %d, %Y").replace(" 0", " ")
        self.assertEqual(i_date.intent_type, "system_info")
        self.assertEqual(r_date["message"], f"Today is {today}.")
        self.assertEqual(self.step("Open Calculator")[1]["message"], "Preview only. Open Calculator.")
        self.assertEqual(self.step("Minimize it")[1]["message"], "Preview only. Minimize Calculator.")
        self.assertEqual(self.step("Bring it back")[1]["message"], "Preview only. Restore Calculator.")
        self.assertEqual(self.step("Close it")[1]["message"], "Preview only. Close Calculator.")
        self.assertEqual(recognize_intent("Go to sleep", self.ctx).action, "sleep")

    def test_journey_b_friday_search_followup_and_guide(self):
        self.memory.set_speaker("friday")
        self.assertEqual(recognize_intent("Friday wake up", self.ctx).action, "wake")
        _, r1 = self.step("Search Google for electric vehicles")
        self.assertIn("electric vehicles", r1["message"])
        i2, r2 = self.step("Search the same thing on YouTube")
        self.assertEqual((i2.intent_type, i2.application, i2.parameters["query"]), ("search", "YouTube", "electric vehicles"))
        self.assertIn("YouTube", r2["message"])
        self.assertEqual(recognize_intent("Show commands", self.ctx).action, "guide")
        self.assertEqual(recognize_intent("Hide commands", self.ctx).action, "dismiss")
        self.assertEqual(recognize_intent("Background mode", self.ctx).action, "hide")

    def test_journey_c_halo_desk_app_commands(self):
        self.assertEqual(recognize_intent("Jarvis wake up", self.ctx).action, "wake")
        self.assertEqual(recognize_intent("Activate Halo Desk", self.ctx).action, "halo")
        self.memory.set_workspace_mode("halo")
        self.assertEqual(recognize_intent("Show app commands", self.ctx).action, "apps")
        self.assertEqual(recognize_intent("Hide commands", self.ctx).action, "dismiss")
        self.assertEqual(self.step("Open Calculator")[1]["message"], "Preview only. Open Calculator.")
        self.assertEqual(self.step("Close Calculator")[1]["message"], "Preview only. Close Calculator.")
        self.assertEqual(recognize_intent("Normal mode", self.ctx).action, "normal")

    def test_journey_d_chatgpt_draft_correction_and_cancel(self):
        self.approvals.request("ai_prompt", "ChatGPT", {"prompt": "explain binary search"}, "ChatGPT · explain binary search")
        corr = self.approvals.respond("Change the prompt to explain binary search using Python.")
        self.assertEqual(corr.outcome, "corrected")
        self.assertEqual(corr.approval.parameters["prompt"], "explain binary search using Python.")
        rej = self.approvals.respond("Cancel")
        self.assertEqual(rej.outcome, "rejected")
        self.assertIsNone(rej.authorized_action)
        self.assertIsNone(self.approvals.current())

    def test_journey_e_email_draft_corrections_and_rejection(self):
        self.approvals.request(
            "email_draft", "Gmail",
            {"recipient": "old@example.edu", "subject": "Assignment", "message": "Sending today."},
            "Gmail draft",
        )
        r1 = self.approvals.respond("Change the recipient to prof@example.edu")
        self.assertEqual(r1.outcome, "corrected")
        old_id = r1.approval.id
        r2 = self.approvals.respond("Change the message to Submitting tomorrow.")
        self.assertEqual(r2.outcome, "corrected")
        self.assertNotEqual(r2.approval.id, old_id)
        # Rejecting must produce no authorized action.
        rej = self.approvals.respond("No")
        self.assertEqual(rej.outcome, "rejected")
        self.assertIsNone(rej.authorized_action)
        self.assertEqual(self.approvals.respond("Yes, confirm").outcome, "no_pending")

    def test_journey_f_single_use_approval_blocks_repeat_yes(self):
        self.approvals.request("whatsapp_draft", "WhatsApp", {"message": "On my way."}, "WhatsApp draft")
        first = self.approvals.respond("Yes, confirm")
        self.assertEqual(first.outcome, "approved")
        self.assertIsNotNone(first.authorized_action)
        second = self.approvals.respond("Yes")
        self.assertEqual(second.outcome, "no_pending")
        self.assertIsNone(second.authorized_action)

    def test_journey_g_educational_followup_and_interruption(self):
        self.memory.record_qa("Explain Ohm's law.", "Voltage equals current times resistance.", "jarvis")
        self.assertEqual(recognize_intent("Jarvis, stop", self.ctx).action, "stop")
        intent, res = self.step("Explain it more simply")
        self.assertEqual(intent.intent_type, "question")
        self.assertIn("Ohm's law", res["contextPrompt"])
        # Ensure clock_reply never misfires on unrelated educational questions.
        self.assertIsNone(clock_reply("Explain Ohm's law."))

    def test_journey_h_silence_and_background_noise_ignored(self):
        rng = np.random.default_rng(123)
        n = 24000
        silence = np.zeros(n, dtype=np.float32)
        fan = rng.normal(0, 0.025, n).astype(np.float32)
        clicks = np.zeros(n, dtype=np.float32)
        for pos in range(2000, n - 1000, 4000):
            clicks[pos:pos + 300] = rng.normal(0, 0.35, 300) * np.exp(-np.arange(300) / 60)
        for clip in (silence, fan, clicks):
            pcm = (np.clip(clip, -1, 1) * 32767).astype("<i2").tobytes()
            self.assertFalse(contains_speech(pcm))

    def test_journey_i_switch_between_jarvis_and_friday(self):
        self.assertNotEqual(VOICES["jarvis"][0], VOICES["friday"][0])
        self.memory.set_speaker("jarvis")
        self.memory.set_pending_approval({"action": "quit"})
        self.memory.record_qa("What is inductance?", "Inductance opposes changes in current.", "jarvis")
        self.memory.set_speaker("friday")
        self.assertEqual(self.memory.speaker, "friday")
        # Pending approval is dropped on agent switch, while safe educational Q&A remains available.
        self.assertIsNone(self.memory.pop_pending_approval())
        self.assertIn("inductance", (self.memory.previous_question or "").lower())
        self.assertEqual(recognize_intent("Friday stop", self.ctx).action, "stop")
