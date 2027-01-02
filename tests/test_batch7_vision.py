"""Prompts 065-069 — Crop validation, privacy blacklist, and vision prompt-injection safety."""
from pathlib import Path
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import study_vision as sv
from privacy import PrivacyBlacklist


def _png_bytes(width: int, height: int) -> bytes:
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + ihdr + b"\x00\x00\x00\x00"


class Batch7VisionPrivacyTests(unittest.TestCase):
    def test_validate_crop_bounds_and_headers(self):
        self.assertTrue(sv.validate_crop(_png_bytes(640, 360)))
        for bad in (b"not-a-png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 10, _png_bytes(0, 100), _png_bytes(3000, 100)):
            with self.assertRaises(ValueError):
                sv.validate_crop(bad)

    def test_privacy_blacklist_persists_custom_rules_without_default_loss(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "blacklist.json"
            pb = PrivacyBlacklist(path)
            pb.add_keyword("MySecretVault")
            snap = pb.snapshot()
            self.assertIn("1password", snap["defaultKeywords"])
            self.assertIn("mysecretvault", snap["customKeywords"])
            # Reload from disk verifies persistence.
            pb2 = PrivacyBlacklist(path)
            self.assertIn("mysecretvault", pb2.snapshot()["customKeywords"])


if __name__ == "__main__":
    unittest.main()
