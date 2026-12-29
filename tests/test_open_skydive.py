"""Tests for Open Skydive parity backend modules (privacy, safe-copy office, human override)."""

from pathlib import Path
import tempfile
import unittest

from gesture_control import GestureControl
from office_tools import export_safe_copy, preview_file
from privacy import PrivacyBlacklist


class OpenSkydiveBackendTests(unittest.TestCase):
    def test_privacy_blacklist_defaults_and_persistence(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "blacklist.json"
            guard = PrivacyBlacklist(path=cfg)
            self.assertEqual(guard.matches_window("1Password — Chrome", "chrome.exe"), "1password")
            self.assertEqual(guard.matches_window("Vault", "keepassxc.exe"), "keepassxc.exe")
            self.assertEqual(guard.matches_window("InPrivate Window", "msedge.exe"), "inprivate")
            self.assertIsNone(guard.matches_window("Circuit Analysis PDF", "msedge.exe"))

            guard.add_keyword("SecretBank")
            reloaded = PrivacyBlacklist(path=cfg)
            self.assertEqual(reloaded.matches_window("My SecretBank Statement", "chrome.exe"), "secretbank")

            reloaded.set_enabled(False)
            self.assertIsNone(reloaded.matches_window("1Password Vault", "1password.exe"))

            reloaded.set_enabled(True)
            reloaded.remove_keyword("secretbank")
            self.assertIsNone(reloaded.matches_window("My SecretBank Statement", "chrome.exe"))

    def test_office_preview_and_safe_copy_never_modify_original(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "budget.csv"
            original = "Item,Status,Amount\nHosting,Overdue,120\nDomain,Paid,15\nAPI,Overdue,45\n"
            src.write_text(original, encoding="utf-8")

            preview = preview_file(str(src), filter_text="overdue")
            self.assertEqual(preview["kind"], "table")
            self.assertEqual(preview["totalRows"], 3)
            self.assertEqual(preview["matchedRows"], 2)
            self.assertTrue(preview["readOnly"])

            copied = export_safe_copy(str(src), filter_text="overdue")
            self.assertTrue(copied["saved"])
            self.assertFalse(copied["originalTouched"])
            self.assertEqual(copied["rowsWritten"], 2)
            self.assertEqual(src.read_text(encoding="utf-8"), original)
            copy_text = Path(copied["copyPath"]).read_text(encoding="utf-8")
            self.assertIn("Hosting", copy_text)
            self.assertNotIn("Domain", copy_text)

            with self.assertRaises(ValueError):
                preview_file(str(Path(tmp) / "nope.exe"))

    def test_human_input_wins_physical_mouse_override(self):
        ctrl = GestureControl()
        ctrl.last_cursor = (100, 100)
        # Moving physical mouse externally > 28px triggers human override pause.
        self.assertTrue(ctrl._human_moved((220, 100), (102, 100), 10.0))
        # Remains paused briefly after override.
        self.assertTrue(ctrl._human_moved((100, 100), (100, 100), 10.5))
        # Resumes after cooldown when physical mouse settles.
        self.assertFalse(ctrl._human_moved((100, 100), (100, 100), 12.0))


    def test_picker_proof_is_bound_to_path_and_session(self):
        import hmac
        import os
        from unittest.mock import patch
        from server import picked_path
        with patch.dict(os.environ, {"JARVIS_PICKER_KEY": "ephemeral"}):
            path = r"C:\study\measures.csv"
            proof = hmac.digest(b"ephemeral", path.encode(), "sha256").hex()
            self.assertEqual(picked_path(proof + ":" + path), path)
            for invalid in [path, proof + ":" + path + ".xlsx", "x:" + path]:
                with self.assertRaises(ValueError):
                    picked_path(invalid)

    def test_spreadsheet_values_only_and_no_copy_collisions(self):
        import openpyxl
        with tempfile.TemporaryDirectory() as tmp:
            book = openpyxl.Workbook()
            book.active.append(["Topic", "Score"])
            book.active.append(["Circuits", 42])
            book.active.append(["@formula", "=10+3"])
            src = Path(tmp) / "results.xlsx"
            book.save(src)
            book.close()
            self.assertEqual(preview_file(str(src))["rows"], [["Circuits", "42"], ["@formula", ""]])
            a = export_safe_copy(str(src))
            b = export_safe_copy(str(src))
            self.assertNotEqual(a["copyPath"], b["copyPath"])
            self.assertIn("'@formula", Path(a["copyPath"]).read_text())

    def test_shared_privacy_format_and_override_survive_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "shield.json"
            file.write_text('{"enabled":true,"customKeywords":["payroll"]}')
            guard = PrivacyBlacklist(file)
            self.assertTrue(guard.matches_window("Payroll account"))
            self.assertTrue(guard.matches_window("Account", "payroll.exe"))
        ctrl = GestureControl()
        ctrl.last_cursor = (12, 12)
        self.assertTrue(ctrl._human_moved((250, 150), (12, 12), 1))
        ctrl.release()
        self.assertTrue(ctrl._human_moved((250, 150), (12, 12), 1.4))
        self.assertFalse(ctrl._human_moved((250, 150), (12, 12), 2.5))


if __name__ == "__main__":
    unittest.main()
