"""Phase 06 centralized ApprovalEngine regression tests."""

import unittest

from pydantic import ValidationError

from approval import ApprovalEngine, PendingApproval, requires_approval, risk_for_action


class FakeClock:
    def __init__(self, start=100.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class ApprovalEngineTests(unittest.TestCase):
    def test_risk_levels_and_immutability(self):
        self.assertFalse(requires_approval(risk_for_action("open_app")))
        self.assertFalse(requires_approval(risk_for_action("read_time")))
        self.assertTrue(requires_approval(risk_for_action("email_draft")))
        self.assertTrue(requires_approval(risk_for_action("whatsapp_draft")))
        self.assertTrue(requires_approval(risk_for_action("ai_prompt")))
        self.assertEqual(risk_for_action("batch_close", window_count=2), "sensitive")

        engine = ApprovalEngine(clock=FakeClock())
        req = engine.request("email_draft", "Gmail", {"recipient": "prof@example.edu", "message": "Hi"}, "Email draft")
        self.assertIsInstance(req, PendingApproval)
        with self.assertRaises(ValidationError):
            req.status = "approved"

    def test_bare_yes_and_single_use_consumption(self):
        engine = ApprovalEngine(clock=FakeClock())
        self.assertEqual(engine.respond("yes").outcome, "no_pending")

        engine.request("email_draft", "Gmail", {"recipient": "prof@example.edu", "message": "Submitting tomorrow"}, "Email")
        approved = engine.respond("Yes, confirm")
        self.assertEqual(approved.outcome, "approved")
        self.assertEqual(approved.authorized_action.status, "consumed")
        self.assertEqual(engine.respond("Yes, confirm").outcome, "no_pending")

    def test_untrusted_sources_replay_stale_and_expiry(self):
        clock = FakeClock(50.0)
        engine = ApprovalEngine(ttl_seconds=60.0, clock=clock)
        first = engine.request("whatsapp_draft", "WhatsApp", {"message": "Hello"}, "WhatsApp draft")

        for source in ("assistant_speech", "background_media", "model_output", "document", "webpage"):
            with self.subTest(source=source):
                self.assertEqual(engine.respond("yes confirm", source=source).outcome, "untrusted_source")
                with self.assertRaises(ValueError):
                    engine.request("whatsapp_draft", "WhatsApp", {}, "x", source=source)

        self.assertEqual(engine.respond("yes", heard_at=49.0).outcome, "replayed")
        self.assertEqual(engine.respond("not sure", transcript_id="t1").outcome, "ambiguous")
        self.assertEqual(engine.respond("yes", transcript_id="t1").outcome, "replayed")

        # Parameter correction invalidates old ID.
        corr = engine.respond("Change the message to On my way")
        self.assertEqual(corr.outcome, "corrected")
        self.assertNotEqual(corr.approval.id, first.id)
        self.assertNotEqual(corr.approval.payload_hash, first.payload_hash)
        self.assertEqual(engine.respond("yes", expected_id=first.id).outcome, "invalidated")

        # Rejection & expiry.
        clock.advance(61.0)
        self.assertEqual(engine.respond("yes").outcome, "expired")

    def test_nested_request_and_cancellation(self):
        engine = ApprovalEngine(clock=FakeClock())
        first = engine.request("ai_prompt", "ChatGPT", {"prompt": "First"}, "First")
        second = engine.request("batch_close", "Chrome and Notepad", {"count": "2"}, "Close 2 windows")
        self.assertEqual(engine.respond("yes", expected_id=first.id).outcome, "invalidated")
        self.assertEqual(engine.current().id, second.id)
        self.assertEqual(engine.respond("Don't do it").outcome, "rejected")
        self.assertIsNone(engine.current())
