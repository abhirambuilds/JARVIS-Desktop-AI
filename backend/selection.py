'''Read only selected text on an explicit global shortcut. Never use the clipboard.'''
import json
import sys


def selection(control, pattern_id):
    for _ in range(5):
        if control is None or control.IsPassword:
            return {}
        pattern = control.GetPattern(pattern_id)
        if pattern:
            ranges = pattern.GetSelection()
            if len(ranges) == 1:
                text = ranges[0].GetText(1101)
                if text.strip() and len(text) <= 1100:
                    return {"text":text, "control":control.ControlTypeName}
        control = control.GetParentControl()
    return {}


if __name__ == "__main__":
    import uiautomation as auto
    try:
        result = selection(auto.GetFocusedControl(), auto.PatternId.TextPattern)
    except Exception:
        result = {}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
