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
                    result = {"text": text, "control": control.ControlTypeName}
                    if hasattr(ranges[0], "Clone"):
                        try:
                            # Expand a clone by up to 150 characters on each side.
                            nearby = ranges[0].Clone()
                            nearby.MoveEndpointByUnit(0, 0, -150, 0)
                            nearby.MoveEndpointByUnit(1, 0, 150, 0)
                            before, found, after = nearby.GetText(1400).partition(text)
                            if found and (before.strip() or after.strip()):
                                result["context"] = before[-150:] + " […] " + after[:150]
                        except Exception:
                            pass  # Some accessible controls only support GetSelection.
                    return result
                return {}
            if len(ranges) > 1:
                return {}
        control = control.GetParentControl()
    return {}


if __name__ == "__main__":
    from pathlib import Path
    import win32gui
    from privacy import PrivacyBlacklist
    guard = PrivacyBlacklist(Path(sys.argv[2]) if len(sys.argv) > 2 else None)
    mode = sys.argv[1] if len(sys.argv) > 1 else "--selection"
    hwnd = win32gui.GetForegroundWindow()
    if not hwnd:
        sys.exit(1)
    if mode == "--display":
        print(json.dumps({"blocked": bool(guard.check_visible_windows())}))
        sys.exit()
    if guard.blocked(hwnd):
        print('{"blocked":true}')
        sys.exit()
    if mode == "--foreground":
        print(json.dumps({"blocked": False, "hwnd": hwnd, "bounds": win32gui.GetWindowRect(hwnd)}))
        sys.exit()
    import uiautomation as auto
    try:
        result = selection(auto.GetFocusedControl(), auto.PatternId.TextPattern)
    except Exception:
        result = {}
    if win32gui.GetForegroundWindow() != hwnd or guard.blocked(hwnd):
        result = {}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
