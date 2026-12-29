"""Narrow, local-only actions for Halo's explicitly selected camera tools."""
import math
import threading
import time

import win32api
import win32con
import win32gui

from input_actions import _key_combo, _mouse_click, _scroll, execute_input_action
from windows_control import MEDIA, media_command, process_name

SLIDES = {
    "next slide": (win32con.VK_NEXT,), "previous slide": (win32con.VK_PRIOR,),
    "first slide": (win32con.VK_HOME,), "last slide": (win32con.VK_END,),
    "pointer": (win32con.VK_CONTROL, ord("A")), "pen": (win32con.VK_CONTROL, ord("P")),
    "laser": (win32con.VK_CONTROL, ord("L")), "clear ink": (ord("E"),),
    "black screen": (ord("B"),), "white screen": (ord("W"),),
}
WINDOW_MACROS = {
    "snap left": (win32con.VK_LWIN, win32con.VK_LEFT),
    "snap right": (win32con.VK_LWIN, win32con.VK_RIGHT),
    "maximize window": (win32con.VK_LWIN, win32con.VK_UP),
    "minimize window": (win32con.VK_LWIN, win32con.VK_DOWN),
    "task view": (win32con.VK_LWIN, win32con.VK_TAB),
    "show desktop": (win32con.VK_LWIN, ord("D")),
    "prev desktop": (win32con.VK_LWIN, win32con.VK_CONTROL, win32con.VK_LEFT),
    "next desktop": (win32con.VK_LWIN, win32con.VK_CONTROL, win32con.VK_RIGHT),
    "screenshot": (win32con.VK_LWIN, win32con.VK_SHIFT, ord("S")),
    "copy": (win32con.VK_CONTROL, ord("C")),
    "paste": (win32con.VK_CONTROL, ord("V")),
    "undo": (win32con.VK_CONTROL, ord("Z")),
    "redo": (win32con.VK_CONTROL, ord("Y")),
    "new tab": (win32con.VK_CONTROL, ord("T")),
    "close tab": (win32con.VK_CONTROL, ord("W")),
    "zoom in": (win32con.VK_CONTROL, 0xBB),
    "zoom out": (win32con.VK_CONTROL, 0xBD),
    "zoom reset": (win32con.VK_CONTROL, ord("0")),
}
MOUSE = {"move", "tap", "double", "right", "press", "drag", "release", "scroll up", "scroll down"}
ACTIONS = MOUSE | set(SLIDES) | set(WINDOW_MACROS) | set(MEDIA) | {"brighter", "dimmer", "switch app", "notepad"}
TERMINALS = {"cmd.exe", "conhost.exe", "windowsterminal.exe", "powershell.exe", "pwsh.exe", "electron.exe"}


def brightness(direction):
    import pythoncom
    import win32com.client
    pythoncom.CoInitialize()
    try:
        service = win32com.client.GetObject(r"winmgmts:\\.\root\WMI")
        current = next(iter(service.ExecQuery("SELECT * FROM WmiMonitorBrightness WHERE Active=TRUE")))
        methods = next(item for item in service.ExecQuery("SELECT * FROM WmiMonitorBrightnessMethods")
                       if item.InstanceName == current.InstanceName)
        level = min(100, max(10, int(current.CurrentBrightness) + direction * 5))
        methods.WmiSetBrightness(0, level)
        return f"Brightness {level}%"
    except Exception:
        return "Display brightness control unavailable"
    finally:
        pythoncom.CoUninitialize()


def validate(payload):
    if not isinstance(payload, dict):
        raise ValueError
    action = payload.get("action")
    if not isinstance(action, str) or action not in ACTIONS:
        raise ValueError
    fields = {"action", "preview"}
    if type(payload.get("preview")) is not bool:
        raise ValueError
    if action in {"move", "press", "drag"} and payload.get("slides") is True:
        fields.add("slides")
    if action in MOUSE - {"release"}:
        fields.update(("x", "y"))
        for key in ("x", "y"):
            n = payload.get(key)
            if type(n) not in (float, int) or not math.isfinite(n) or not 0 <= n <= 1:
                raise ValueError
    if action == "notepad":
        fields.add("text")
        value = payload.get("text")
        if not isinstance(value, str) or not 0 < len(value.strip()) <= 320 or not value.isprintable():
            raise ValueError
    if set(payload) != fields:
        raise ValueError
    return action


class GestureControl:
    def __init__(self):
        self.lock = threading.RLock()
        self.held = None
        self.last = 0
        self.timer = None
        self.last_cursor = None
        self.human_override_until = 0.0

    def _human_moved(self, current, target, now):
        """Open Skydive human-input-wins guard: pause synthetic drags if physical mouse moved externally."""
        if now < self.human_override_until:
            return True
        if self.last_cursor is None:
            return False
        dx = abs(current[0] - self.last_cursor[0])
        dy = abs(current[1] - self.last_cursor[1])
        if dx > 28 or dy > 28:
            # Verify it wasn't just our own previous SetCursorPos jump (handled via last_cursor).
            self.human_override_until = now + 1.2
            return True
        return now < self.human_override_until

    def release(self):
        with self.lock:
            if self.held is not None:
                win32api.mouse_event(win32con.MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
                self.held = None
            if self.timer:
                self.timer.cancel()
                self.timer = None
            self.last_cursor = None

    def _watch(self):
        with self.lock:
            if self.held is None:
                return
            if time.monotonic() - self.last >= .55:
                self.release()
                return
            self.timer = threading.Timer(.25, self._watch)
            self.timer.daemon = True
            self.timer.start()

    def run(self, data, preview=False):
        action = validate(data)
        if action == "release":
            self.release()
            return "Released"
        if preview or data["preview"]:
            self.release()
            return "Preview · " + action
        if data.get("slides"):
            hwnd = win32gui.GetForegroundWindow()
            if not hwnd or process_name(hwnd) != "powerpnt.exe" or win32gui.GetClassName(hwnd) not in {"screenClass", "PPTSlideShowWindowClass"}:
                self.release()
                return "Focus a running PowerPoint slide show"
        if action in MOUSE:
            with self.lock:
                return self._pointer(action, data)
        self.release()
        if action in MEDIA:
            media_command(action)
        elif action in WINDOW_MACROS:
            hwnd = win32gui.GetForegroundWindow()
            if action in {"copy", "paste", "undo", "redo", "new tab", "close tab", "zoom in", "zoom out", "zoom reset"}:
                from privacy import PrivacyBlacklist
                if (not hwnd or process_name(hwnd) in TERMINALS | {"", "code.exe", "devenv.exe", "antigravity.exe"}
                        or PrivacyBlacklist().blocked(hwnd) or hwnd != win32gui.GetForegroundWindow()):
                    return "Focus an ordinary application outside protected windows"
            _key_combo(WINDOW_MACROS[action])
        elif action in SLIDES:
            hwnd = win32gui.GetForegroundWindow()
            if not hwnd or process_name(hwnd) != "powerpnt.exe" or win32gui.GetClassName(hwnd) not in {"screenClass", "PPTSlideShowWindowClass"}:
                return "Focus a running PowerPoint slide show"
            if hwnd != win32gui.GetForegroundWindow():
                return "Slide show lost focus"
            _key_combo(SLIDES[action])
        elif action == "switch app":
            _key_combo((win32con.VK_MENU, win32con.VK_TAB))
        elif action in ("brighter", "dimmer"):
            return brightness(1 if action == "brighter" else -1)
        elif action == "notepad":
            return execute_input_action("write in Notepad: " + data["text"])["message"]
        return action.capitalize()

    def _pointer(self, action, data):
        # Never synthesize input over a background app, our own overlay or a shell.
        pos = tuple(round(data[k] * (win32api.GetSystemMetrics(i) - 1)) for i, k in enumerate(("x", "y")))
        now = time.monotonic()
        try:
            current_pos = win32api.GetCursorPos()
            if self._human_moved(current_pos, pos, now):
                self.release()
                return "Paused — physical mouse moved (human input wins)"
        except Exception:
            self.release()
            return "Pointer unavailable"
        if action == "move":
            self.release()
            win32api.SetCursorPos(pos)
            self.last_cursor = pos
            return ""
        hwnd = win32gui.GetForegroundWindow()
        target = win32gui.WindowFromPoint(pos)
        if (not hwnd or not target or win32gui.GetAncestor(target, 2) != hwnd
                or process_name(hwnd) in TERMINALS | {""} or (self.held and self.held != hwnd)):
            self.release()
            return "Point inside the focused app"
        if action == "drag" and self.held is None:
            return "Release pinch and try again"
        win32api.SetCursorPos(pos)
        self.last_cursor = pos
        if win32gui.GetForegroundWindow() != hwnd:
            self.release()
            return "Focus changed"
        if action in {"press", "drag"}:
            self.last = time.monotonic()
            if action == "press" and self.held is None:
                if win32api.GetAsyncKeyState(win32con.VK_LBUTTON) & 0x8000:
                    return "Mouse already in use"
                self.held = hwnd
                self._watch()
                win32api.mouse_event(win32con.MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
        elif self.held is None:
            if action.startswith("scroll"):
                _scroll(vertical=240 if action == "scroll up" else -240)
            else:
                _mouse_click("right" if action == "right" else "left", 2 if action == "double" else 1)
        return ""
