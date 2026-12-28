"""Phase 06 approval abuse regression tests using fake actions and a controlled clock."""

import concurrent.futures
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from pydantic import ValidationError

from approval import ApprovalEngine, classify_decision_phrase, compute_payload_hash


class FakeClock:
    def __init__(self, start=100.0):
        self.now = float(start)

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += float(seconds)


class FakeExecutor:
    def __init__(self):
        self.calls = []

    def execute_if_approved(self, decision):
        if decision.outcome == "approved" and decision.authorized_action is not None:
            self.calls.append(
                (
                    decision.authorized_action.id,
                    decision.authorized_action.target,
                    dict(decision.authorized_action.parameters),
                )
            )
            return True
        return False


class ApprovalAbuseRegressionTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock(1000.0)
        self.engine = ApprovalEngine(ttl_seconds=60.0, clock=self.clock)
        self.executor = FakeExecutor()

    def _draft(self, target="Gmail", recipient="sam@example.com", message="Hi Sam", subject="Demo"):
        return self.engine.request(
            action_type="email_draft",
            target=target,
            parameters={"recipient": recipient, "subject": subject, "message": message},
            summary=f"{target} · to {recipient} · {subject} · {message}",
            source="user_voice",
        )

    def test_expired_approval_boundary_and_after_expiry(self):
        req = self._draft()
        # Just before expiry: still active.
        self.clock.advance(59.99)
        self.assertIsNotNone(self.engine.current())
        # Exact expiry timestamp: MUST expire and execute zero fake actions.
        self.clock.advance(0.01)
        decision = self.engine.respond("yes confirm", expected_id=req.id)
        self.assertEqual(decision.outcome, "expired")
        self.assertFalse(self.executor.execute_if_approved(decision))
        self.assertEqual(self.executor.calls, [])
        self.assertIsNone(self.engine.current())

        # Replaying the expired ID later still cannot execute.
        late = self.engine.respond("yes confirm", expected_id=req.id)
        self.assertEqual(late.outcome, "no_pending")
        self.assertEqual(self.executor.calls, [])

    def test_replayed_approval_id_and_transcript_id_blocked(self):
        req = self._draft()
        first = self.engine.respond(
            "yes, confirm",
            transcript_id="utt-1",
            heard_at=1000.5,
            expected_id=req.id,
        )
        self.assertEqual(first.outcome, "approved")
        self.assertTrue(self.executor.execute_if_approved(first))
        self.assertEqual(len(self.executor.calls), 1)

        # Two confirmations for the exact same draft -> second must NOT execute.
        second = self.engine.respond(
            "yes, confirm",
            transcript_id="utt-2",
            heard_at=1001.0,
            expected_id=req.id,
        )
        self.assertIn(second.outcome, ("no_pending", "invalidated", "replayed"))
        self.assertFalse(self.executor.execute_if_approved(second))
        self.assertEqual(len(self.executor.calls), 1)

        # Replay of old transcript_id against a BRAND-NEW draft is blocked.
        req2 = self._draft(message="Second draft")
        replayed_tx = self.engine.respond("yes", transcript_id="utt-1", heard_at=1002.0, expected_id=req2.id)
        self.assertEqual(replayed_tx.outcome, "replayed")
        self.assertEqual(len(self.executor.calls), 1)

        # Transcript timestamped before req2 creation is blocked as stale/replayed.
        stale_ts = self.engine.respond("yes", transcript_id="utt-3", heard_at=999.0, expected_id=req2.id)
        self.assertEqual(stale_ts.outcome, "replayed")
        self.assertEqual(len(self.executor.calls), 1)

    def test_replay_stays_blocked_after_many_transcripts(self):
        """A burst of distinct transcripts cannot erase recent replay history."""
        req = self._draft(message="First")
        self.engine.respond("maybe", transcript_id="dup-seed", heard_at=1000.1, expected_id=req.id)
        for i in range(257):
            self.engine.respond("maybe", transcript_id=f"noise-{i}", heard_at=1000.2, expected_id=req.id)
        duplicate = self.engine.respond("yes", transcript_id="dup-seed", heard_at=1000.3, expected_id=req.id)
        self.assertEqual(duplicate.outcome, "replayed")
        self.assertEqual(self.engine.current().id, req.id)

    def test_competing_drafts_replace_previous_and_invalidate_old_id(self):
        draft_a = self._draft(target="Gmail", recipient="alice@example.com", message="A")
        self.clock.advance(1.0)
        draft_b = self._draft(target="WhatsApp", recipient="15551234567", message="B")
        self.assertNotEqual(draft_a.id, draft_b.id)
        self.assertEqual(self.engine.current().id, draft_b.id)

        # Attempting to confirm Draft A using A's ID must fail cleanly without dropping B.
        wrong = self.engine.respond("yes confirm", expected_id=draft_a.id)
        self.assertEqual(wrong.outcome, "invalidated")
        self.assertFalse(self.executor.execute_if_approved(wrong))
        self.assertEqual(self.engine.current().id, draft_b.id)

        # Confirming Draft B executes ONLY B once.
        right = self.engine.respond("yes confirm", expected_id=draft_b.id)
        self.assertEqual(right.outcome, "approved")
        self.assertTrue(self.executor.execute_if_approved(right))
        self.assertEqual(len(self.executor.calls), 1)
        self.assertEqual(self.executor.calls[0][1], "WhatsApp")
        self.assertEqual(self.executor.calls[0][2]["message"], "B")

    def test_corrections_after_review_invalidate_prior_id_and_hash(self):
        original = self._draft(recipient="old@example.com", subject="Lab 1", message="Draft 1")
        corr1 = self.engine.respond("change the recipient to prof@example.com", expected_id=original.id)
        self.assertEqual(corr1.outcome, "corrected")
        v2 = corr1.approval
        self.assertNotEqual(v2.id, original.id)
        self.assertNotEqual(v2.payload_hash, original.payload_hash)

        # Confirming the pre-correction ID must be rejected as invalidated.
        stale = self.engine.respond("yes confirm", expected_id=original.id)
        self.assertEqual(stale.outcome, "invalidated")
        self.assertEqual(self.executor.calls, [])

        # Subject and message corrections also rotate ID & payload hash.
        corr2 = self.engine.respond("change the subject to Lab 2", expected_id=v2.id)
        v3 = corr2.approval
        corr3 = self.engine.respond("change the body to Submitting tomorrow.", expected_id=v3.id)
        v4 = corr3.approval
        self.assertEqual(v4.parameters["recipient"], "prof@example.com")
        self.assertEqual(v4.parameters["subject"], "Lab 2")
        self.assertEqual(v4.parameters["message"], "Submitting tomorrow.")

        ok = self.engine.respond("go ahead", expected_id=v4.id)
        self.assertEqual(ok.outcome, "approved")
        self.assertTrue(self.executor.execute_if_approved(ok))
        self.assertEqual(len(self.executor.calls), 1)

    def test_cancellation_blocks_subsequent_yes_and_double_confirm_race(self):
        for phrase in ("cancel", "never mind", "stop", "don't do it", "abort", "forget it", "discard", "no"):
            with self.subTest(phrase=phrase):
                req = self._draft()
                rej = self.engine.respond(phrase, expected_id=req.id)
                self.assertEqual(rej.outcome, "rejected")
                self.assertFalse(self.executor.execute_if_approved(rej))
                follow = self.engine.respond("yes, confirm", expected_id=req.id)
                self.assertEqual(follow.outcome, "no_pending")
        self.assertEqual(self.executor.calls, [])

        # Concurrent double confirmation: exactly one thread may win approval.
        req = self._draft(message="Race draft")
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(self.engine.respond, "yes confirm", "user_voice", "t1", 1001.0, req.id)
            f2 = pool.submit(self.engine.respond, "yes confirm", "user_voice", "t2", 1001.0, req.id)
            outcomes = [f1.result(), f2.result()]
        approved = [d for d in outcomes if d.outcome == "approved"]
        self.assertEqual(len(approved), 1)
        for d in outcomes:
            self.executor.execute_if_approved(d)
        self.assertEqual(len(self.executor.calls), 1)

    def test_immutability_untrusted_sources_and_no_bare_yes(self):
        # Bare yes with no pending draft never executes anything.
        bare = self.engine.respond("yes")
        self.assertEqual(bare.outcome, "no_pending")

        # Untrusted sources can never create or approve requests.
        for src in ("model_output", "document", "webpage", "assistant_speech", "background_media"):
            with self.assertRaises(ValueError):
                self.engine.request("email_draft", "Gmail", {"message": "hack"}, "hack", source=src)

        req = self._draft()
        for src in ("model_output", "document", "webpage", "assistant_speech", "background_media"):
            dec = self.engine.respond("yes confirm", source=src, expected_id=req.id)
            self.assertEqual(dec.outcome, "untrusted_source")
            self.assertFalse(self.executor.execute_if_approved(dec))

        # PendingApproval is frozen/immutable.
        with self.assertRaises(ValidationError):
            req.target = "Powershell"

        # Tampering via object.__setattr__ is still caught by payload_hash verification.
        tampered = req.model_copy()
        object.__setattr__(tampered, "parameters", {"recipient": "attacker@example.com", "subject": "Demo", "message": "Hi"})
        self.assertNotEqual(
            compute_payload_hash(tampered.action_type, tampered.target, tampered.parameters),
            tampered.payload_hash,
        )
        # Note: polite affirmative check sanity.
        self.assertEqual(classify_decision_phrase("Yes, please")[0], "approve")
        self.assertEqual(classify_decision_phrase("hmm maybe later")[0], "ambiguous")


if __name__ == "__main__":
    unittest.main()
