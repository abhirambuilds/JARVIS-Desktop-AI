"""Safety & validation tests for backend/gesture_control.py."""

import unittest

from gesture_control import ACTIONS, GestureControl, SLIDES, WINDOW_MACROS, validate


class GestureControlTests(unittest.TestCase):
    def test_validates_all_window_and_slide_macros(self):
        for action in list(WINDOW_MACROS) + list(SLIDES):
            self.assertIn(action, ACTIONS)
            self.assertEqual(validate({"action": action, "preview": True}), action)

    def test_rejects_invalid_or_malicious_payloads(self):
        for bad in (
            {"action": "shell_exec", "preview": False},
            {"action": "tap", "preview": False, "x": float("nan"), "y": 0.5},
            {"action": "tap", "preview": False, "x": 1.2, "y": 0.5},
            {"action": "notepad", "preview": False, "text": ""},
            {"action": "notepad", "preview": False, "text": "x" * 400},
            {"action": "copy", "preview": False, "extra": 1},
            {"action": "copy", "preview": "yes"},
        ):
            with self.assertRaises(ValueError, msg=str(bad)):
                validate(bad)

    def test_preview_mode_never_invokes_os_input(self):
        ctrl = GestureControl()
        for action in ("snap left", "task view", "show desktop", "screenshot", "copy", "paste", "undo", "black screen", "tap"):
            payload = {"action": action, "preview": True}
            if action == "tap":
                payload.update(x=0.5, y=0.5)
            self.assertEqual(ctrl.run(payload, preview=True), "Preview · " + action)


if __name__ == "__main__":
    unittest.main()
