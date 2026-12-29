"""Phase 15 tests: AI delegation registry, literal prompt preservation, no prompt-in-URL,
zip-slip/symlink/size guards, conflict detection, rollback, allowlist test runner,
and loopback preview of the synthetic expense tracker demo."""

from __future__ import annotations

import io
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from delegation import (
    DEFAULT_PROVIDERS,
    DelegationManager,
    LocalPreviewServer,
    ProviderSpec,
    SYNTHETIC_EXPENSE_TRACKER,
    SafeProjectWorkspace,
    run_explicit_check,
)


class Phase15DelegationTests(unittest.TestCase):
    def test_handoff_literal_no_url_leak_cancel_and_response(self):
        dm = DelegationManager()
        self.assertGreaterEqual(len(dm.registry()), 3)
        prompt = "Build a parser:\n```py\nx = 1\n```"
        prep = dm.prepare("ChatGPT", prompt, sources=[{"name": "env.txt", "excerpt": "ok\napi_key=sk-secretvalue12345"}])
        self.assertTrue(prep["ok"])
        self.assertNotIn("?", prep["destination"])
        self.assertNotIn("sk-secretvalue", prep["attachments"][0]["excerpt"])
        self.assertEqual(prep["prompt"], prompt)

        # Changed destination invalidates
        bad_dest = dm.confirm_handoff("yes confirm", expected_destination="https://evil.invalid")
        self.assertFalse(bad_dest["ok"])

        # Same prompt + shorten + confirm
        same = dm.prepare("Claude", None, shorten=True)
        self.assertTrue(same["ok"])
        ok = dm.confirm_handoff("yes confirm")
        self.assertTrue(ok["ok"])
        self.assertEqual(ok["state"], "entered")  # honest manual-paste state!

        # Import untrusted response + reject stale conversation
        self.assertTrue(dm.import_response(same["handoffId"], "code proposal", conversation_id="conv-1")["untrusted"])
        self.assertFalse(dm.import_response(same["handoffId"], "stale", conversation_id="conv-2")["ok"])

        # Unavailable provider rejected
        dm2 = DelegationManager(providers={"ChatGPT": ProviderSpec("ChatGPT", "off", "https://chatgpt.com", False, "none", True, False)})
        self.assertFalse(dm2.prepare("ChatGPT", "hi")["ok"])

    def test_workspace_security_patch_conflict_and_rollback(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws = SafeProjectWorkspace(Path(tmp) / "proj")
            ws.write_file("a.txt", b"hello\n")

            # Zip-slip blocked
            zbuf = io.BytesIO()
            with zipfile.ZipFile(zbuf, "w") as zf:
                zf.writestr("../escape.txt", b"bad")
            with self.assertRaises(ValueError):
                ws.import_zip_bytes(zbuf.getvalue())

            # Symlink zip entry blocked
            sbuf = io.BytesIO()
            with zipfile.ZipFile(sbuf, "w") as zf:
                zi = zipfile.ZipInfo("link.txt")
                zi.external_attr = 0o120777 << 16
                zf.writestr(zi, b"/etc/passwd")
            with self.assertRaises(ValueError):
                ws.import_zip_bytes(sbuf.getvalue())

            # Oversized file blocked
            with self.assertRaises(ValueError):
                ws.write_file("huge.bin", b"x" * (1024 * 1024 + 1))

            # Rejecting patch leaves original untouched
            preview = ws.preview_changeset({"a.txt": "updated\n"})
            self.assertIn("-hello", preview["diffs"]["a.txt"])
            res_empty = ws.apply_changeset({"a.txt": "updated\n"}, preview["expectedHashes"], [])
            self.assertEqual((ws.root / "a.txt").read_text(encoding="utf-8"), "hello\n")
            self.assertEqual(res_empty["applied"], [])

            # Accept + rollback restores exact original
            self.assertFalse(ws.apply_changeset({"a.txt": "different"}, preview["expectedHashes"], ["a.txt"])["ok"])
            self.assertFalse(ws.apply_changeset({"a.txt": "updated\n", "b.txt": "new\n"}, preview["expectedHashes"], ["b.txt"])["ok"])
            preview = ws.preview_changeset({"a.txt": "updated\n", "b.txt": "new\n"})
            res = ws.apply_changeset({"a.txt": "updated\n", "b.txt": "new\n"}, preview["expectedHashes"], ["a.txt", "b.txt"])
            self.assertTrue(res["ok"])
            self.assertEqual((ws.root / "a.txt").read_text(encoding="utf-8"), "updated\n")
            ws.write_file("b.txt", b"owner edit")
            self.assertFalse(ws.rollback(res["snapshotId"])["ok"])
            self.assertEqual((ws.root / "b.txt").read_bytes(), b"owner edit")
            ws.write_file("b.txt", b"new\n")
            self.assertTrue(ws.rollback(res["snapshotId"])["ok"])
            self.assertEqual((ws.root / "a.txt").read_text(encoding="utf-8"), "hello\n")
            self.assertFalse((ws.root / "b.txt").exists())

            # Conflict detection prevents stale overwrite
            preview2 = ws.preview_changeset({"a.txt": "stale\n"})
            ws.write_file("a.txt", b"concurrent edit\n")
            conflict = ws.apply_changeset({"a.txt": "stale\n"}, preview2["expectedHashes"], ["a.txt"])
            self.assertFalse(conflict["ok"])
            self.assertIn("Conflict", conflict["error"])

    def test_explicit_runner_and_expense_tracker_loopback_preview(self):
        with tempfile.TemporaryDirectory() as tmp:
            proj = Path(tmp) / "expense"
            ws = SafeProjectWorkspace(proj)
            for name, content in SYNTHETIC_EXPENSE_TRACKER.items():
                ws.write_file(name, content.encode("utf-8"))

            # Reject non-allowlisted executable
            self.assertFalse(run_explicit_check(["cmd", "/c", "echo hi"], proj)["ok"])

            # Verify synthetic expense tracker CRUD logic via node (add, total, edit, remove)
            self.assertFalse(run_explicit_check(["node", "-e", "process.exit(0)"], proj)["ok"])
            chk = run_explicit_check([
                "node", "-e",
                "const t=require('./app.js');"
                "if(!t.addExpense('Coffee',4.5))process.exit(1);"
                "if(!t.addExpense('Book',15.5))process.exit(1);"
                "if(t.total()!==20)process.exit(2);"
                "if(!t.editExpense(1,'Tea',3))process.exit(3);"
                "if(!t.removeExpense(2))process.exit(4);"
                "if(t.total()!==3)process.exit(5);"
                "console.log('EXPENSE_OK');"
            ], proj, trusted_fixture=True)
            self.assertTrue(chk["ok"], chk)
            self.assertIn("EXPENSE_OK", chk["stdout"])

            # Loopback preview server health + HTML check + clean teardown
            srv = LocalPreviewServer(proj)
            try:
                url = srv.start()
                self.assertTrue(url.startswith("http://127.0.0.1:"))
                hc = srv.health_check()
                self.assertTrue(hc["ok"])
                self.assertIn("Expense Tracker", hc["body"])
            finally:
                srv.stop()

            # Explicit failing test reported accurately
            bad = run_explicit_check([sys.executable, "-c", "raise SystemExit(3)"], proj, trusted_fixture=True)
            self.assertFalse(bad["ok"])
            self.assertEqual(bad["returncode"], 3)


if __name__ == "__main__":
    unittest.main()
