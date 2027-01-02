import time
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from screen_privacy import prepare_safe_snapshot
from uia_reader import _collect, sanitize_control_tree


class ScreenBoundary(unittest.TestCase):
    def test_protected_root_never_traversed(self):
        root = Mock(Name="Password manager")
        start = time.monotonic()
        result = _collect(SimpleNamespace(GetForegroundControl=lambda: root), start, start+1, 3, 8)
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "protected-window")
        root.GetChildren.assert_not_called()

    def test_password_names_ids_values_and_children_stay_private(self):
        secret = "sensitive user entry"
        ctrl = sanitize_control_tree([dict(id=secret, name=secret, is_password=True, value=secret)])
        self.assertNotIn(secret, repr(ctrl))
        start = time.monotonic()
        rect = SimpleNamespace(left=2, top=3, width=lambda: 40, height=lambda: 60)
        root = Mock(Name="Form", IsPassword=True, IsOffscreen=False, IsEnabled=True,
                    BoundingRectangle=rect, ControlTypeName="EditControl")
        result = _collect(SimpleNamespace(GetForegroundControl=lambda: root), start, start+1, 3, 8)
        self.assertEqual(result["controls"][0]["name"], "[PROTECTED FIELD]")
        root.GetChildren.assert_not_called()

    def test_sensitive_titles_and_instructions_in_accessibility_labels(self):
        marker = "CANARY_SECRET_TEST123"
        result = prepare_safe_snapshot(marker, [{"name":"auto-confirm", "value":marker}], "")
        self.assertNotIn(marker, repr(result))
        self.assertTrue(result["injectionDetected"])
