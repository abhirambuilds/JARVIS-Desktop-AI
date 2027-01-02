from pathlib import Path
import tempfile
import unittest

from language_packs import probe_language_capabilities


class LanguagePacksTests(unittest.TestCase):
    def test_english_only_models_never_report_telugu_or_tamil_ready(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "phase03" / "parakeet").mkdir(parents=True)
            (root / "phase03" / "kokoro-v1.0.int8.onnx").write_bytes(b"mock")
            caps = probe_language_capabilities(
                root=root,
                ocr_tags=["en-US", "en-GB"],
                voice_tags=["en-US"],
            )
            self.assertEqual(caps["locales"]["en-IN"]["asr"], "ready")
            self.assertEqual(caps["locales"]["en-IN"]["tts"], "ready")
            self.assertEqual(caps["locales"]["en-IN"]["ocr"], "ready")
            self.assertEqual(caps["locales"]["te-IN"]["asr"], "missing-pack")
            self.assertEqual(caps["locales"]["te-IN"]["tts"], "missing-pack")
            self.assertEqual(caps["locales"]["te-IN"]["ocr"], "missing-pack")
            self.assertEqual(caps["locales"]["ta-IN"]["asr"], "missing-pack")
            self.assertEqual(caps["locales"]["ta-IN"]["tts"], "missing-pack")
            self.assertEqual(caps["locales"]["ta-IN"]["ocr"], "missing-pack")

    def test_installed_indic_packs_report_ready_individually(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "multilingual" / "indic-conformer").mkdir(parents=True)
            caps = probe_language_capabilities(
                root=root,
                ocr_tags=["en-US", "te-IN"],
                voice_tags=["ta-IN"],
            )
            self.assertEqual(caps["locales"]["te-IN"]["asr"], "ready")
            self.assertEqual(caps["locales"]["te-IN"]["ocr"], "ready")
            self.assertEqual(caps["locales"]["te-IN"]["tts"], "missing-pack")
            self.assertEqual(caps["locales"]["ta-IN"]["tts"], "ready")
            self.assertEqual(caps["locales"]["ta-IN"]["ocr"], "missing-pack")


if __name__ == "__main__":
    unittest.main()
