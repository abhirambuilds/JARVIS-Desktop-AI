import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from selection import selection


def control(texts=(), parent=None, password=False):
    return SimpleNamespace(
        IsPassword=password,
        ControlTypeName="DocumentControl",
        GetParentControl=lambda: parent,
        GetPattern=lambda _: SimpleNamespace(GetSelection=lambda: [
            SimpleNamespace(GetText=lambda limit, text=text: text[:limit]) for text in texts
        ]),
    )


class SelectionTests(unittest.TestCase):
    def test_reads_selected_range_from_parent(self):
        self.assertEqual(selection(control(parent=control(("V = I·R",))), 1),
                         {"text": "V = I·R", "control": "DocumentControl"})

    def test_rejects_password_controls(self):
        focused = control(("sample password",), password=True)
        focused.GetPattern = Mock(side_effect=AssertionError("password pattern must not be read"))
        self.assertEqual(selection(focused, 1), {})

    def test_rejects_oversized_and_multiple_selections(self):
        for texts in (("x" * 1101,), ("one", "two"), (" ",)):
            with self.subTest(lengths=[len(text) for text in texts]):
                self.assertEqual(selection(control(texts), 1), {})
