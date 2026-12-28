"""Resolve a specific Windows window or browser tab before controlling it."""
from pathlib import Path
from urllib.parse import urlsplit

import psutil
import pywintypes
import win32api
import win32con
import win32gui
import win32process


PROCESSES = {
    "calculator": {"calculatorapp.exe", "calculator.exe"},
    "explorer": {"explorer.exe"}, "chrome": {"chrome.exe"},
    "notepad": {"notepad.exe"}, "code": {"code.exe"},
    "powerpoint": {"powerpnt.exe"}, "word": {"winword.exe"}, "excel": {"excel.exe"},
    "paint": {"mspaint.exe"}, "edge": {"msedge.exe"},
    "chatgpt": {"chatgpt.exe"}, "claude": {"claude.exe"},
    "whatsapp": {"whatsapp.exe", "whatsapp.root.exe"},
    "spotify": {"spotify.exe"},
}
BROWSERS = {"chrome.exe", "msedge.exe"}


def process_name(hwnd):
    try:
        return psutil.Process(win32process.GetWindowThreadProcessId(hwnd)[1]).name().lower()
    except (psutil.Error, pywintypes.error):
        return ""


def windows(program):
    matches = []
    frames = []
    names = PROCESSES.get(program, set())

    def inspect(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd) or not win32gui.GetWindowTextLength(hwnd):
            return
        if program == "explorer" and win32gui.GetClassName(hwnd) != "CabinetWClass":
            return
        name = process_name(hwnd)
        if name in names:
            matches.append(hwnd)
        elif name == "applicationframehost.exe" and program in {"calculator", "whatsapp"}:
            children = []
            win32gui.EnumChildWindows(hwnd, lambda child, _: children.append(process_name(child)), None)
            if names.intersection(children):
                matches.append(hwnd)
            elif win32gui.IsIconic(hwnd) and win32gui.GetClassName(hwnd) == "ApplicationFrameWindow":
                frames.append(hwnd)

    win32gui.EnumWindows(inspect, None)
    # Windows detaches a Store app's CoreWindow from its host on minimize.
    for i, hwnd in enumerate(matches):
        if win32gui.GetClassName(hwnd) == "Windows.UI.Core.CoreWindow":
            same = [f for f in frames if win32gui.GetWindowText(f) == win32gui.GetWindowText(hwnd)]
            if len(same) == 1:
                matches[i] = same[0]
    return list(dict.fromkeys(matches))


def raise_window(hwnd):
    if win32gui.IsIconic(hwnd):
        win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
    try:
        win32gui.SetForegroundWindow(hwnd)
    except pywintypes.error:
        pass
    if win32gui.GetForegroundWindow() != hwnd:
        # Windows can deny keyboard focus to a background process. Raise the
        # requested window visually without leaving it pinned.
        if not win32gui.GetWindowLong(hwnd, win32con.GWL_EXSTYLE) & win32con.WS_EX_TOPMOST:
            flags = win32con.SWP_NOSIZE | win32con.SWP_NOMOVE | win32con.SWP_SHOWWINDOW
            win32gui.SetWindowPos(hwnd, win32con.HWND_TOPMOST, 0, 0, 0, 0, flags)
            win32gui.SetWindowPos(hwnd, win32con.HWND_NOTOPMOST, 0, 0, 0, 0, flags)


def focus_window(program):
    found = windows(program)
    if found:
        raise_window(found[0])
    return bool(found)


def at_site(address, url):
    parsed = urlsplit(address if "://" in address else "https://" + address)
    host = (parsed.hostname or "").removeprefix("www.")
    expected = urlsplit(url).hostname.removeprefix("www.")
    # Maps redirects maps.google.com to www.google.com/maps/...
    if host == "google.com" and parsed.path.split("/")[1:2] == ["maps"]:
        host = "maps.google.com"
    return parsed.scheme == "https" and host == expected and parsed.username is None


def browser_controls(hwnd):
    import uiautomation as auto
    window = auto.ControlFromHandle(hwnd)
    # Inspect browser chrome only. Never interpret page content as browser controls.
    tabs = []
    address = None
    def walk(node, depth):
        nonlocal address
        if depth > 15 or node.ControlTypeName == "DocumentControl":
            return
        if node.ControlTypeName == "TabItemControl":
            tabs.append(node)
            return
        if node.ControlTypeName == "EditControl" and node.Name.lower() in {
                "address and search bar", "address bar", "search or enter web address"}:
            address = node
            return
        for child in node.GetChildren():
            walk(child, depth + 1)
    walk(window, 0)
    return address, tabs


def close_tab(tab):
    import uiautomation as auto
    for child, _ in auto.WalkControl(tab, maxDepth=4):
        if child.ControlTypeName == "ButtonControl" and child.Name.lower().startswith("close"):
            child.GetInvokePattern().Invoke()
            return True
    return False


def control_site(target, verb):
    import uiautomation as auto
    with auto.UIAutomationInitializerInThread():
        for hwnd in windows("chrome") + windows("edge"):
            try:
                bar, tabs = browser_controls(hwnd)
                if not bar or not at_site(bar.GetValuePattern().Value, target.url):
                    continue
                if verb != "close":
                    return control_window(hwnd, target.name, verb)
                selected = [tab for tab in tabs if tab.GetSelectionItemPattern().IsSelected]
                if len(selected) == 1 and at_site(bar.GetValuePattern().Value, target.url):
                    if close_tab(selected[0]):
                        return "Closing " + target.name + "."
            except (OSError, LookupError, RuntimeError, AttributeError, ValueError):
                continue
    return "Select the " + target.name + " tab in Chrome and try again."


def control_window(hwnd, name, verb):
    if verb == "close":
        win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
        return "Closing " + name + "."
    if verb == "minimize":
        win32gui.ShowWindow(hwnd, win32con.SW_MINIMIZE)
        return "Minimizing " + name + "."
    if verb in ("maximize", "restore"):
        win32gui.ShowWindow(hwnd, win32con.SW_MAXIMIZE if verb == "maximize" else win32con.SW_RESTORE)
    raise_window(hwnd)
    return name + " is in front."


def study_window(filename, verb):
    if not filename:
        return "Open a document with Open study material first."
    name = filename.casefold()
    if name.endswith(".pdf"):
        import uiautomation as auto
        with auto.UIAutomationInitializerInThread():
            for hwnd in windows("edge") + windows("chrome"):
                if not win32gui.GetWindowText(hwnd).casefold().startswith(name):
                    continue
                bar, tabs = browser_controls(hwnd)
                if not bar:
                    continue
                from urllib.parse import unquote
                address = urlsplit(bar.GetValuePattern().Value)
                if address.scheme != "file" or Path(unquote(address.path)).name.casefold() != name:
                    continue
                if verb != "close":
                    return control_window(hwnd, "Study material", verb)
                for tab in tabs:
                    if tab.GetSelectionItemPattern().IsSelected and close_tab(tab):
                        return "Closing study material."
    else:
        for hwnd in windows("powerpoint"):
            title = win32gui.GetWindowText(hwnd).casefold().split(" - ")[0]
            if title in (name, Path(name).stem):
                return control_window(hwnd, "Study material", verb)
    return "I could not verify that document in PowerPoint, Chrome or Edge."


def control(target, verb):
    program = target.program or target.name.lower()
    found = windows(program)
    if found:
        if verb == "close" and len(found) > 1 and win32gui.GetForegroundWindow() not in found:
            return "Multiple windows are open. Bring the one you want to close to the front."
        hwnd = win32gui.GetForegroundWindow() if win32gui.GetForegroundWindow() in found else found[0]
        if hwnd not in windows(program):
            return "The window changed. Try again."
        return control_window(hwnd, target.name, verb)
    if target.url:
        return control_site(target, verb)
    return "I could not find an open " + target.name + " window."


MEDIA = {"volume up": 0xAF, "volume down": 0xAE, "toggle mute": 0xAD,
         "play music": 0xB3, "pause music": 0xB3, "play pause": 0xB3,
         "next track": 0xB0, "previous track": 0xB1}
MEDIA_ALIASES = {
    **MEDIA,
    "increase volume": 0xAF, "turn up volume": 0xAF, "turn up the volume": 0xAF,
    "volume higher": 0xAF, "raise volume": 0xAF, "louder": 0xAF,
    "decrease volume": 0xAE, "turn down volume": 0xAE, "turn down the volume": 0xAE,
    "lower volume": 0xAE, "volume lower": 0xAE, "quieter": 0xAE,
    "mute audio": 0xAD, "mute sound": 0xAD, "mute system": 0xAD,
    "unmute audio": 0xAD, "unmute sound": 0xAD, "unmute": 0xAD,
    "resume music": 0xB3, "pause": 0xB3, "play": 0xB3,
    "next song": 0xB0, "skip track": 0xB0, "skip song": 0xB0,
    "previous song": 0xB1, "last track": 0xB1, "last song": 0xB1,
}


def media_command(name):
    key = MEDIA_ALIASES[name]
    for _ in range(3 if key in (0xAF, 0xAE) else 1):
        win32api.keybd_event(key, 0, 0, 0)
        win32api.keybd_event(key, 0, win32con.KEYEVENTF_KEYUP, 0)
    return "Done."
