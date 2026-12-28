"""Allowlisted Win32 mouse & keyboard actions and explicit editor dictation.

Safety invariants:
  - Strict static allowlist of common safe desktop/navigation/editing actions.
  - Zero shell execution, zero arbitrary command execution, zero credential access.
  - No destructive OS actions (no format, delete-system, shutdown, restart, lock, registry).
  - Explicit user-initiated "type <text>" / "write <text>" dictation only into the focused window
    (max 400 chars, never from model output, webpages, or documents).
"""

from dataclasses import dataclass
import ctypes
from ctypes import wintypes
import re
import time

import win32api
import win32con
import win32gui

# Virtual-Key constants
VK_BACK = 0x08
VK_TAB = 0x09
VK_RETURN = 0x0D
VK_SHIFT = 0x10
VK_CONTROL = 0x11
VK_MENU = 0x12  # Alt
VK_ESCAPE = 0x1B
VK_SPACE = 0x20
VK_PRIOR = 0x21  # Page Up
VK_NEXT = 0x22   # Page Down
VK_END = 0x23
VK_HOME = 0x24
VK_LEFT = 0x25
VK_UP = 0x26
VK_RIGHT = 0x27
VK_DOWN = 0x28
VK_SNAPSHOT = 0x2C
VK_INSERT = 0x2D
VK_DELETE = 0x2E
VK_LWIN = 0x5B
VK_ADD = 0x6B
VK_SUBTRACT = 0x6D
VK_F1 = 0x70
VK_F2 = 0x71
VK_F3 = 0x72
VK_F4 = 0x73
VK_F5 = 0x74
VK_F6 = 0x75
VK_F11 = 0x7A
VK_OEM_PLUS = 0xBB
VK_OEM_MINUS = 0xBD
VK_OEM_COMMA = 0xBC
VK_OEM_PERIOD = 0xBE
VK_OEM_2 = 0xBF  # /?
VK_OEM_4 = 0xDB  # [{
VK_OEM_6 = 0xDD  # ]}

# Key helpers
def _vk(char: str) -> int:
    return ord(char.upper())


MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_HWHEEL = 0x1000
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_MIDDLEDOWN = 0x0020
MOUSEEVENTF_MIDDLEUP = 0x0040
WHEEL_DELTA = 120
INPUT_MOUSE = 0
INPUT_KEYBOARD = 1
KEYEVENTF_UNICODE = 0x0004
KEYEVENTF_KEYUP = 0x0002


class _MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.POINTER(wintypes.ULONG)),
    ]


class _KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.POINTER(wintypes.ULONG)),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("mi", _MOUSEINPUT), ("ki", _KEYBDINPUT)]


class _INPUT(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("u", _INPUT_UNION)]


def _send_inputs(items: list[_INPUT]) -> None:
    if not items:
        return
    arr = (_INPUT * len(items))(*items)
    if ctypes.windll.user32.SendInput(len(items), arr, ctypes.sizeof(_INPUT)) != len(items):
        raise OSError("Windows rejected the input")


def _key_combo(keys: tuple[int, ...], repeat: int = 1) -> None:
    events = []
    for _ in range(repeat):
        for group, flags in ((keys, 0), (reversed(keys), KEYEVENTF_KEYUP)):
            for key in group:
                extra = win32con.KEYEVENTF_EXTENDEDKEY if key in {
                    VK_PRIOR, VK_NEXT, VK_END, VK_HOME, VK_LEFT, VK_UP, VK_RIGHT,
                    VK_DOWN, VK_INSERT, VK_DELETE, VK_LWIN, VK_SNAPSHOT,
                } else 0
                events.append(_INPUT(type=INPUT_KEYBOARD, u=_INPUT_UNION(
                    ki=_KEYBDINPUT(key, 0, flags | extra, 0, None))))
    _send_inputs(events)


def _scroll(vertical: int = 0, horizontal: int = 0) -> None:
    if vertical:
        inp = _INPUT(type=INPUT_MOUSE, u=_INPUT_UNION(mi=_MOUSEINPUT(
            dx=0, dy=0, mouseData=ctypes.c_uint32(vertical).value,
            dwFlags=MOUSEEVENTF_WHEEL, time=0, dwExtraInfo=None,
        )))
        _send_inputs([inp])
    if horizontal:
        inp = _INPUT(type=INPUT_MOUSE, u=_INPUT_UNION(mi=_MOUSEINPUT(
            dx=0, dy=0, mouseData=ctypes.c_uint32(horizontal).value,
            dwFlags=MOUSEEVENTF_HWHEEL, time=0, dwExtraInfo=None,
        )))
        _send_inputs([inp])


def _mouse_click(button: str, clicks: int = 1) -> None:
    down, up = {
        "left": (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
        "right": (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
        "middle": (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
    }[button]
    for _ in range(clicks):
        _send_inputs([
            _INPUT(type=INPUT_MOUSE, u=_INPUT_UNION(mi=_MOUSEINPUT(0, 0, 0, down, 0, None))),
            _INPUT(type=INPUT_MOUSE, u=_INPUT_UNION(mi=_MOUSEINPUT(0, 0, 0, up, 0, None))),
        ])


def _type_unicode(text: str) -> None:
    # One SendInput call prevents other key events from interleaving. Windows
    # takes UTF-16 code units, including both halves of supplementary symbols.
    events = []
    for code in memoryview(text.encode("utf-16-le")).cast("H"):
        for flags in (KEYEVENTF_UNICODE, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP):
            events.append(_INPUT(type=INPUT_KEYBOARD, u=_INPUT_UNION(ki=_KEYBDINPUT(0, code, flags, 0, None))))
    _send_inputs(events)


@dataclass(frozen=True)
class InputActionSpec:
    name: str
    kind: str  # key, scroll, click, move, text
    label: str
    keys: tuple[int, ...] = ()
    repeat: int = 1
    dy: int = 0
    dx: int = 0
    button: str = "left"
    clicks: int = 1
    text: str = ""


# Commonly used mouse, scrolling, browser, editing, window, and navigation commands.
_SPECS: tuple[tuple[tuple[str, ...], InputActionSpec], ...] = (
    # Scrolling (vertical & horizontal)
    (("scroll down", "scroll down a bit", "scroll lower", "move down", "go down slightly"),
     InputActionSpec("scroll_down", "scroll", "Scrolling down.", dy=-WHEEL_DELTA * 5)),
    (("scroll down more", "scroll way down", "big scroll down", "scroll down fast", "scroll down a lot"),
     InputActionSpec("scroll_down_more", "scroll", "Scrolling further down.", dy=-WHEEL_DELTA * 12)),
    (("scroll up", "scroll up a bit", "scroll higher", "move up", "go up slightly"),
     InputActionSpec("scroll_up", "scroll", "Scrolling up.", dy=WHEEL_DELTA * 5)),
    (("scroll up more", "scroll way up", "big scroll up", "scroll up fast", "scroll up a lot"),
     InputActionSpec("scroll_up_more", "scroll", "Scrolling further up.", dy=WHEEL_DELTA * 12)),
    (("scroll left", "pan left"),
     InputActionSpec("scroll_left", "scroll", "Scrolling left.", dx=-WHEEL_DELTA * 5)),
    (("scroll right", "pan right"),
     InputActionSpec("scroll_right", "scroll", "Scrolling right.", dx=WHEEL_DELTA * 5)),
    (("page down", "next page", "scroll one page down"),
     InputActionSpec("page_down", "key", "Page down.", keys=(VK_NEXT,))),
    (("page up", "previous page", "scroll one page up"),
     InputActionSpec("page_up", "key", "Page up.", keys=(VK_PRIOR,))),
    (("scroll to top", "go to top", "jump to top", "top of page", "back to top", "scroll top"),
     InputActionSpec("scroll_top", "key", "Scrolling to top.", keys=(VK_CONTROL, VK_HOME))),
    (("scroll to bottom", "go to bottom", "jump to bottom", "bottom of page", "scroll bottom"),
     InputActionSpec("scroll_bottom", "key", "Scrolling to bottom.", keys=(VK_CONTROL, VK_END))),

    # Mouse clicks
    (("click", "left click", "mouse click", "click here"),
     InputActionSpec("left_click", "click", "Clicked.", button="left", clicks=1)),
    (("double click", "open item"),
     InputActionSpec("double_click", "click", "Double clicked.", button="left", clicks=2)),
    (("right click", "context menu", "open menu"),
     InputActionSpec("right_click", "click", "Right clicked.", button="right", clicks=1)),
    (("middle click", "open in background tab"),
     InputActionSpec("middle_click", "click", "Middle clicked.", button="middle", clicks=1)),

    # Clipboard & editing
    (("copy", "copy that", "copy this", "copy selection", "copy it"),
     InputActionSpec("copy", "key", "Copied.", keys=(VK_CONTROL, _vk("C")))),
    (("paste", "paste that", "paste this", "paste here", "paste it"),
     InputActionSpec("paste", "key", "Pasted.", keys=(VK_CONTROL, _vk("V")))),
    (("paste plain text", "paste without formatting"),
     InputActionSpec("paste_plain", "key", "Pasted plain text.", keys=(VK_CONTROL, VK_SHIFT, _vk("V")))),
    (("cut", "cut that", "cut this", "cut selection", "cut it"),
     InputActionSpec("cut", "key", "Cut.", keys=(VK_CONTROL, _vk("X")))),
    (("undo", "undo that", "undo last action", "go back one edit"),
     InputActionSpec("undo", "key", "Undone.", keys=(VK_CONTROL, _vk("Z")))),
    (("redo", "redo that", "redo last action"),
     InputActionSpec("redo", "key", "Redone.", keys=(VK_CONTROL, _vk("Y")))),
    (("select all", "highlight all", "highlight everything", "select everything"),
     InputActionSpec("select_all", "key", "Selected all.", keys=(VK_CONTROL, _vk("A")))),
    (("save", "save file", "save this", "save document", "save work"),
     InputActionSpec("save", "key", "Saved.", keys=(VK_CONTROL, _vk("S")))),
    (("save as", "save a copy"),
     InputActionSpec("save_as", "key", "Opening Save As.", keys=(VK_CONTROL, VK_SHIFT, _vk("S")))),
    (("print", "print page", "print this", "print document"),
     InputActionSpec("print", "key", "Opening print dialog.", keys=(VK_CONTROL, _vk("P")))),
    (("find", "find on page", "search page", "find text", "open find"),
     InputActionSpec("find", "key", "Opening find.", keys=(VK_CONTROL, _vk("F")))),
    (("find and replace", "replace text"),
     InputActionSpec("replace", "key", "Opening replace.", keys=(VK_CONTROL, _vk("H")))),
    (("find next", "next match"),
     InputActionSpec("find_next", "key", "Next match.", keys=(VK_F3,))),
    (("find previous", "previous match"),
     InputActionSpec("find_prev", "key", "Previous match.", keys=(VK_SHIFT, VK_F3))),
    (("new file", "new document", "create new file"),
     InputActionSpec("new_file", "key", "Creating a new file.", keys=(VK_CONTROL, _vk("N")))),
    (("open file", "open document dialog"),
     InputActionSpec("open_file", "key", "Opening file dialog.", keys=(VK_CONTROL, _vk("O")))),
    (("bold", "make bold", "toggle bold"),
     InputActionSpec("bold", "key", "Toggled bold.", keys=(VK_CONTROL, _vk("B")))),
    (("italic", "make italic", "toggle italic"),
     InputActionSpec("italic", "key", "Toggled italic.", keys=(VK_CONTROL, _vk("I")))),
    (("underline", "toggle underline"),
     InputActionSpec("underline", "key", "Toggled underline.", keys=(VK_CONTROL, _vk("U")))),
    (("indent", "indent line"),
     InputActionSpec("indent", "key", "Indented.", keys=(VK_TAB,))),
    (("outdent", "unindent", "shift tab"),
     InputActionSpec("outdent", "key", "Outdented.", keys=(VK_SHIFT, VK_TAB))),
    (("duplicate line",),
     InputActionSpec("duplicate_line", "key", "Duplicating line in VS Code.", keys=(VK_SHIFT, VK_MENU, VK_DOWN))),
    (("comment line", "toggle comment"),
     InputActionSpec("comment_line", "key", "Toggled comment.", keys=(VK_CONTROL, VK_OEM_2))),
    (("format document", "auto format"),
     InputActionSpec("format_doc", "key", "Formatting document.", keys=(VK_SHIFT, VK_MENU, _vk("F")))),
    (("rename", "rename item", "rename file"),
     InputActionSpec("rename", "key", "Rename mode.", keys=(VK_F2,))),

    # Browser & Tabs
    (("new tab", "open new tab", "add tab"),
     InputActionSpec("new_tab", "key", "Opened a new tab.", keys=(VK_CONTROL, _vk("T")))),
    (("close tab", "close this tab", "shut tab"),
     InputActionSpec("close_tab", "key", "Closed tab.", keys=(VK_CONTROL, _vk("W")))),
    (("reopen tab", "reopen closed tab", "restore tab", "undo close tab"),
     InputActionSpec("reopen_tab", "key", "Reopened last closed tab.", keys=(VK_CONTROL, VK_SHIFT, _vk("T")))),
    (("next tab", "switch to next tab", "right tab"),
     InputActionSpec("next_tab", "key", "Next tab.", keys=(VK_CONTROL, VK_TAB))),
    (("previous tab", "prev tab", "switch to previous tab", "left tab", "last tab"),
     InputActionSpec("prev_tab", "key", "Previous tab.", keys=(VK_CONTROL, VK_SHIFT, VK_TAB))),
    (("first tab", "tab one", "tab 1"),
     InputActionSpec("tab_1", "key", "Tab one.", keys=(VK_CONTROL, _vk("1")))),
    (("second tab", "tab two", "tab 2"),
     InputActionSpec("tab_2", "key", "Tab two.", keys=(VK_CONTROL, _vk("2")))),
    (("third tab", "tab three", "tab 3"),
     InputActionSpec("tab_3", "key", "Tab three.", keys=(VK_CONTROL, _vk("3")))),
    (("fourth tab", "tab four", "tab 4"),
     InputActionSpec("tab_4", "key", "Tab four.", keys=(VK_CONTROL, _vk("4")))),
    (("fifth tab", "tab five", "tab 5"),
     InputActionSpec("tab_5", "key", "Tab five.", keys=(VK_CONTROL, _vk("5")))),
    (("refresh", "reload", "refresh page", "reload page", "reload tab"),
     InputActionSpec("refresh", "key", "Refreshing.", keys=(VK_CONTROL, _vk("R")))),
    (("hard refresh", "hard reload", "force refresh", "clear cache reload"),
     InputActionSpec("hard_refresh", "key", "Hard refreshing.", keys=(VK_CONTROL, VK_SHIFT, _vk("R")))),
    (("browser back", "previous website", "go back page", "history back"),
     InputActionSpec("browser_back", "key", "Going back.", keys=(VK_MENU, VK_LEFT))),
    (("browser forward", "next website", "go forward", "history forward"),
     InputActionSpec("browser_forward", "key", "Going forward.", keys=(VK_MENU, VK_RIGHT))),
    (("address bar", "focus address bar", "url bar", "select address bar", "select url"),
     InputActionSpec("address_bar", "key", "Address bar focused.", keys=(VK_CONTROL, _vk("L")))),
    (("bookmark", "bookmark page", "bookmark this", "add bookmark", "save bookmark"),
     InputActionSpec("bookmark", "key", "Opening bookmark prompt.", keys=(VK_CONTROL, _vk("D")))),
    (("open bookmarks", "show bookmarks", "bookmarks bar"),
     InputActionSpec("bookmarks", "key", "Toggling bookmarks.", keys=(VK_CONTROL, VK_SHIFT, _vk("B")))),
    (("open history", "browser history", "show history"),
     InputActionSpec("history", "key", "Opening history.", keys=(VK_CONTROL, _vk("H")))),
    (("open downloads", "show downloads", "downloads page"),
     InputActionSpec("downloads", "key", "Opening downloads.", keys=(VK_CONTROL, _vk("J")))),
    (("new incognito", "new private window", "incognito window"),
     InputActionSpec("incognito", "key", "Opening private window.", keys=(VK_CONTROL, VK_SHIFT, _vk("N")))),
    (("new browser window", "new window"),
     InputActionSpec("new_window", "key", "Opening new window.", keys=(VK_CONTROL, _vk("N")))),
    (("duplicate tab",),
     InputActionSpec("duplicate_tab", "key", "Duplicating the browser tab.", keys=(VK_CONTROL, _vk("L")))),
    (("zoom in", "make bigger", "larger text", "increase zoom"),
     InputActionSpec("zoom_in", "key", "Zooming in.", keys=(VK_CONTROL, VK_OEM_PLUS))),
    (("zoom out", "make smaller", "smaller text", "decrease zoom"),
     InputActionSpec("zoom_out", "key", "Zooming out.", keys=(VK_CONTROL, VK_OEM_MINUS))),
    (("reset zoom", "normal zoom", "default zoom", "actual size"),
     InputActionSpec("zoom_reset", "key", "Zoom reset.", keys=(VK_CONTROL, _vk("0")))),
    (("developer tools", "open devtools", "inspect element"),
     InputActionSpec("devtools", "key", "Toggling developer tools.", keys=(VK_CONTROL, VK_SHIFT, _vk("I")))),
    (("toggle fullscreen browser", "browser fullscreen", "f11"),
     InputActionSpec("browser_fullscreen", "key", "Toggling window fullscreen.", keys=(VK_F11,))),

    # Navigation & core keys
    (("press enter", "hit enter", "enter key", "new line"),
     InputActionSpec("enter", "key", "Pressed Enter.", keys=(VK_RETURN,))),
    (("press escape", "hit escape", "escape key", "esc"),
     InputActionSpec("escape", "key", "Pressed Escape.", keys=(VK_ESCAPE,))),
    (("press tab", "next field", "tab key"),
     InputActionSpec("tab", "key", "Pressed Tab.", keys=(VK_TAB,))),
    (("press space", "space bar", "spacebar"),
     InputActionSpec("space", "key", "Pressed Space.", keys=(VK_SPACE,))),
    (("backspace", "delete character", "remove last character", "erase character"),
     InputActionSpec("backspace", "key", "Backspace.", keys=(VK_BACK,))),
    (("delete word", "remove last word", "erase word"),
     InputActionSpec("delete_word", "key", "Deleted previous word.", keys=(VK_CONTROL, VK_BACK))),
    (("press delete", "delete key"),
     InputActionSpec("delete_key", "key", "Pressed Delete.", keys=(VK_DELETE,))),
    (("arrow up", "up arrow", "move cursor up"),
     InputActionSpec("arrow_up", "key", "Up.", keys=(VK_UP,))),
    (("arrow down", "down arrow", "move cursor down"),
     InputActionSpec("arrow_down", "key", "Down.", keys=(VK_DOWN,))),
    (("arrow left", "left arrow", "move cursor left"),
     InputActionSpec("arrow_left", "key", "Left.", keys=(VK_LEFT,))),
    (("arrow right", "right arrow", "move cursor right"),
     InputActionSpec("arrow_right", "key", "Right.", keys=(VK_RIGHT,))),
    (("home key", "start of line", "beginning of line"),
     InputActionSpec("home", "key", "Start of line.", keys=(VK_HOME,))),
    (("end key", "end of line"),
     InputActionSpec("end", "key", "End of line.", keys=(VK_END,))),
    (("next word", "skip word right"),
     InputActionSpec("word_right", "key", "Next word.", keys=(VK_CONTROL, VK_RIGHT))),
    (("previous word", "skip word left"),
     InputActionSpec("word_left", "key", "Previous word.", keys=(VK_CONTROL, VK_LEFT))),
    (("select line", "highlight line"),
     InputActionSpec("select_line", "key", "Selected line.", keys=(VK_HOME,))),
    (("select word left",),
     InputActionSpec("sel_word_left", "key", "Selected previous word.", keys=(VK_CONTROL, VK_SHIFT, VK_LEFT))),
    (("select word right",),
     InputActionSpec("sel_word_right", "key", "Selected next word.", keys=(VK_CONTROL, VK_SHIFT, VK_RIGHT))),
    (("select to start",),
     InputActionSpec("sel_home", "key", "Selected to start of line.", keys=(VK_SHIFT, VK_HOME))),
    (("select to end",),
     InputActionSpec("sel_end", "key", "Selected to end of line.", keys=(VK_SHIFT, VK_END))),

    # Windows management & OS utilities (non-destructive)
    (("switch window", "alt tab", "next window", "last window"),
     InputActionSpec("alt_tab", "key", "Switching window.", keys=(VK_MENU, VK_TAB))),
    (("show desktop", "minimize all windows", "minimize everything", "hide all windows"),
     InputActionSpec("show_desktop", "key", "Showing desktop.", keys=(VK_LWIN, _vk("D")))),
    (("task view", "show all windows", "open task view", "overview"),
     InputActionSpec("task_view", "key", "Opening Task View.", keys=(VK_LWIN, VK_TAB))),
    (("snap window left", "move window left", "tile left"),
     InputActionSpec("win_left", "key", "Snapping window left.", keys=(VK_LWIN, VK_LEFT))),
    (("snap window right", "move window right", "tile right"),
     InputActionSpec("win_right", "key", "Snapping window right.", keys=(VK_LWIN, VK_RIGHT))),
    (("maximize window", "maximize active window", "maximize current window"),
     InputActionSpec("win_up", "key", "Maximizing window.", keys=(VK_LWIN, VK_UP))),
    (("minimize window", "minimize active window", "minimize current window"),
     InputActionSpec("win_down", "key", "Minimizing window.", keys=(VK_LWIN, VK_DOWN))),
    (("take screenshot", "screenshot", "screen snip", "snip screen", "capture screen area"),
     InputActionSpec("snip", "key", "Opening Snipping Tool.", keys=(VK_LWIN, VK_SHIFT, _vk("S")))),
    (("print screen", "full screenshot"),
     InputActionSpec("print_screen", "key", "Captured screen to clipboard.", keys=(VK_SNAPSHOT,))),
    (("clipboard history", "open clipboard", "show clipboard"),
     InputActionSpec("clipboard", "key", "Opening clipboard history.", keys=(VK_LWIN, _vk("V")))),
    (("emoji picker", "open emoji", "show emojis"),
     InputActionSpec("emoji", "key", "Opening emoji picker.", keys=(VK_LWIN, VK_OEM_PERIOD))),
    (("open start menu", "start menu", "windows menu"),
     InputActionSpec("start_menu", "key", "Toggling Start menu.", keys=(VK_LWIN,))),
    (("open windows settings", "system settings", "pc settings"),
     InputActionSpec("settings", "key", "Opening Windows Settings.", keys=(VK_LWIN, _vk("I")))),
    (("open action center", "quick settings", "wifi settings", "bluetooth settings"),
     InputActionSpec("quick_settings", "key", "Opening Quick Settings.", keys=(VK_LWIN, _vk("A")))),
    (("open notifications", "show notifications", "notification center"),
     InputActionSpec("notifications", "key", "Opening notifications.", keys=(VK_LWIN, _vk("N")))),
    (("open task manager", "task manager"),
     InputActionSpec("task_manager", "key", "Opening Task Manager.", keys=(VK_CONTROL, VK_SHIFT, VK_ESCAPE))),
    (("new virtual desktop", "add desktop"),
     InputActionSpec("new_desktop", "key", "Created virtual desktop.", keys=(VK_LWIN, VK_CONTROL, _vk("D")))),
    (("next virtual desktop", "next desktop", "right desktop"),
     InputActionSpec("next_desktop", "key", "Next desktop.", keys=(VK_LWIN, VK_CONTROL, VK_RIGHT))),
    (("previous virtual desktop", "previous desktop", "left desktop"),
     InputActionSpec("prev_desktop", "key", "Previous desktop.", keys=(VK_LWIN, VK_CONTROL, VK_LEFT))),
    (("open command palette", "command palette"),
     InputActionSpec("cmd_palette", "key", "Opening command palette.", keys=(VK_CONTROL, VK_SHIFT, _vk("P")))),
    (("open quick open", "quick open file"),
     InputActionSpec("quick_open", "key", "Opening quick file picker.", keys=(VK_CONTROL, _vk("P")))),
    (("toggle sidebar", "hide sidebar", "show sidebar"),
     InputActionSpec("sidebar", "key", "Toggling sidebar.", keys=(VK_CONTROL, _vk("B")))),
    (("open help", "help key"),
     InputActionSpec("f1", "key", "Opening help.", keys=(VK_F1,))),
    (("focus window menu", "address dropdown"),
     InputActionSpec("f6", "key", "Moved focus.", keys=(VK_F6,))),

    # Common punctuation / quick dictation symbols
    (("insert period", "full stop"),
     InputActionSpec("dot", "text", "Typed period.", text=".")),
    (("insert comma",),
     InputActionSpec("comma", "text", "Typed comma.", text=",")),
    (("insert question mark",),
     InputActionSpec("qmark", "text", "Typed question mark.", text="?")),
    (("insert exclamation mark",),
     InputActionSpec("excl", "text", "Typed exclamation mark.", text="!")),
)

# Flat normalized alias -> spec map for O(1) lookup.
# The first phrase is also the visible command catalogue entry.
def _extra_actions():
    c, s, a, w = VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN
    chords = {
        "sixth tab": (c, "6"), "seventh tab": (c, "7"), "eighth tab": (c, "8"), "last tab": (c, "9"),
        "search tabs": (c, s, "A"), "toggle bookmarks bar": (c, s, "B"),
        "focus browser toolbar": (a, s, "T"), "browser home page": (a, VK_HOME),
        "focus browser search": (c, "K"), "open browser menu": (a, "F"),
        "previous field": (s, VK_TAB), "next pane": (VK_F6,), "previous pane": (s, VK_F6),
        "previous window": (a, s, VK_TAB), "switch document": (c, VK_F6),
        "previous document": (c, s, VK_F6), "show context menu": (s, 0x79),
        "move window to left monitor": (w, s, VK_LEFT), "move window to right monitor": (w, s, VK_RIGHT),
        "open snap layouts": (w, "Z"), "peek at desktop": (w, VK_OEM_COMMA),
        "restore minimized windows": (w, s, "M"), "show projection options": (w, "P"),
        "open quick settings": (w, "A"), "show calendar": (w, "N"),
        "next paragraph": (c, VK_DOWN), "previous paragraph": (c, VK_UP),
        "select character left": (s, VK_LEFT), "select character right": (s, VK_RIGHT),
        "select line above": (s, VK_UP), "select line below": (s, VK_DOWN),
        "select paragraph above": (c, s, VK_UP), "select paragraph below": (c, s, VK_DOWN),
        "select page up": (s, VK_PRIOR), "select page down": (s, VK_NEXT),
        "select to line start": (s, VK_HOME), "select to line end": (s, VK_END),
        "insert page break": (c, VK_RETURN), "insert hyperlink": (c, "K"),
        "align text left": (c, "L"), "align text right": (c, "R"), "center text": (c, "E"),
        "justify text": (c, "J"), "bullet list": (c, s, "L"),
        "increase font size": (c, s, VK_OEM_PERIOD), "decrease font size": (c, s, VK_OEM_COMMA),
        "clear character formatting": (c, VK_SPACE), "change case": (s, VK_F3),
        "next worksheet": (c, VK_NEXT), "previous worksheet": (c, VK_PRIOR),
        "edit current cell": (VK_F2,), "select entire row": (s, VK_SPACE),
        "select entire column": (c, VK_SPACE), "toggle excel filters": (c, s, "L"),
        "format cells": (c, "1"), "excel auto sum": (a, VK_OEM_PLUS),
        "new slide": (c, "M"), "start slide show": (VK_F5,), "present from current slide": (s, VK_F5),
        "go to line": (c, "G"), "select next occurrence": (c, "D"),
        "move line up": (a, VK_UP), "move line down": (a, VK_DOWN),
        "split editor": (c, 0xDC), "toggle word wrap": (a, "Z"),
        "explorer parent folder": (a, VK_UP), "explorer preview pane": (a, "P"),
        "explorer details pane": (a, s, "P"), "show properties": (a, VK_RETURN),
    }
    for phrase, chord in chords.items():
        yield (phrase,), InputActionSpec(phrase.replace(" ", "_"), "key", phrase.capitalize() + ".",
                                         keys=tuple(_vk(k) if isinstance(k, str) else k for k in chord))
    for direction, dx, dy in (("up", 0, -1), ("down", 0, 1), ("left", -1, 0), ("right", 1, 0)):
        for suffix, distance in ((" a little", 12), ("", 80), (" a lot", 300)):
            phrase = "move mouse " + direction + suffix
            yield (phrase, phrase.replace("mouse", "pointer")), InputActionSpec(
                phrase.replace(" ", "_"), "move", phrase.capitalize() + ".", dx=dx * distance, dy=dy * distance)
    for name, char in {"colon": ":", "semicolon": ";", "at sign": "@", "hyphen": "-", "underscore": "_",
                       "slash": "/", "backslash": chr(92), "plus sign": "+", "equals sign": "=",
                       "percent sign": "%", "ampersand": "&", "hash sign": "#", "open bracket": "[",
                       "close bracket": "]", "open parenthesis": "(", "close parenthesis": ")"}.items():
        yield ("insert " + name, "type " + name), InputActionSpec(
            "insert_" + name.replace(" ", "_"), "text", "Inserting " + name + ".", text=char)


_SPECS += tuple(_extra_actions())
INPUT_ALIASES: dict[str, InputActionSpec] = {}
for _aliases, _spec in _SPECS:
    for _alias in _aliases:
        INPUT_ALIASES[_alias] = _spec

_DICTATE_PREFIX = re.compile(
    r"(?i)^(?:please |kindly |just )?(?:type out|write down|type|write|dictate|enter text)(?: this| text| here)?[: ,-]+(.+)$"
)
# Guard against accidentally intercepting "write an email" / "write a whatsapp message" / "write code for ...".
_NON_DICTATION = re.compile(
    r"(?i)^(?:(?:an?|the|my|new|fresh|quick|short)\s+)*(?:e ?mail|gmail|mail|whats ?app|message|prompt|essay|poem|story|report|letter|summary|notes?|code|python|function|program|script|blog|paragraph)\b"
)
_WINDOW_CONTEXT = re.compile(r"(?i)^(?:in|into|on) (?:notepad|the editor|word|this window)[: ,-]+(.+)$")


def available_actions() -> list[str]:
    """Return canonical primary spoken command for every supported action."""
    return [aliases[0] for aliases, _ in _SPECS]


def alias_count() -> int:
    return len(INPUT_ALIASES)


def _normalize(text: str) -> str:
    clean = " ".join(text.split()).strip(" .!?,")
    clean = re.sub(
        r"(?i)^(?:(?:uh|um|now|ok|okay|alright|so|then|well|and|hey|hi|hello)[, ]+)*"
        r"(?:(?:can|could|would) you (?:please |just )?)?(?:please[, ]+|just[, ]+)*",
        "",
        clean,
    )
    clean = re.sub(r"(?i)(?:[, ]+(?:please|for me|right now|jarvis|friday))+$", "", clean)
    return re.sub(r"[^a-z0-9 ]+", " ", clean.lower()).strip()


def match_input_action(text: str) -> tuple[str, InputActionSpec | str] | None:
    """Match an allowlisted desktop input action or explicit dictation string.

    Returns:
      ("action", InputActionSpec) for a static safe action,
      ("type", str) for explicit dictation into the focused window,
      or None when the utterance is not an input action.
    """
    raw = " ".join(text.split()).strip()
    if not raw:
        return None
    # Strip optional leading filler/wake word and trailing please/vocative while keeping dictation text intact.
    stripped = re.sub(
        r"(?i)^(?:(?:hey|hi|hello|okay|ok|now|so|well)[, ]+)*(?:(?:jarvis|friday)[, ]+)?",
        "",
        raw,
    ).strip()
    norm = _normalize(stripped)
    if norm in INPUT_ALIASES:
        return ("action", INPUT_ALIASES[norm])
    # Also support bare "scroll down it" / "scroll up it" / "copy it" style phrasing.
    norm_no_it = re.sub(r"\s+(?:it|this|that|here|there|window|page|screen)$", "", norm)
    if norm_no_it != norm and norm_no_it in INPUT_ALIASES:
        return ("action", INPUT_ALIASES[norm_no_it])

    # A dedicated editor prefix keeps dictated commands literal, even when
    # the payload itself starts with "open", "search", or "write".
    explicit = re.fullmatch(r"(?i)(?:write|type)(?: this)? (?:in|into|on) notepad\s*[:, -]+\s*(.+)", stripped)
    if explicit and 0 < len(explicit[1]) <= 400:
        return ("type", explicit[1])

    # Explicit dictation into currently focused editor / Notepad.
    dictate = _DICTATE_PREFIX.match(stripped)
    if dictate:
        content = dictate[1].strip()
        if not content or len(content) > 400:
            return None
        if _NON_DICTATION.match(content):
            return None
        win_ctx = _WINDOW_CONTEXT.match(content)
        if win_ctx:
            content = win_ctx[1].strip()
        content = re.sub(r"(?i)\s+(?:in|into|on) notepad[.!?]?$", "", content)
        if content and not re.fullmatch(r"(?i)(?:this|it|in notepad|this in notepad)[.!?]?", content):
            return ("type", content)
    return None


def execute_input_action(text: str, preview: bool = False) -> dict | None:
    """Parse and run one safe Win32 input action or explicit dictation."""
    matched = match_input_action(text)
    if matched is None:
        return None
    mode, payload = matched
    if mode == "type":
        assert isinstance(payload, str)
        if preview:
            return {"kind": "preview", "message": f"Preview only. Type “{payload}” into the active window."}
        from windows_control import process_name, windows, raise_window
        try:
            hwnd = win32gui.GetForegroundWindow()
            if re.search(r"(?i)\b(?:in|into|on) notepad\b", text) and process_name(hwnd) != "notepad.exe":
                choices = windows("notepad")
                if len(choices) != 1:
                    return {"kind": "clarify", "message": "Focus one Notepad window and repeat the text."}
                hwnd = choices[0]
                raise_window(hwnd)
            if not hwnd or process_name(hwnd) not in {"notepad.exe", "winword.exe", "wordpad.exe"}:
                return {"kind": "clarify", "message": "Focus Notepad or Word, then say write followed by your text."}
            if hwnd != win32gui.GetForegroundWindow():
                return {"kind": "clarify", "message": "The editor lost focus. No text entered."}
            _type_unicode(payload)
            return {"kind": "input", "message": "Text entered."}
        except Exception:
            return {"kind": "error", "message": "Windows could not enter the text. Check the editor."}

    spec = payload
    assert isinstance(spec, InputActionSpec)
    if preview:
        return {"kind": "preview", "message": f"Preview only. {spec.label}"}
    try:
        from windows_control import process_name, BROWSERS
        hwnd = win32gui.GetForegroundWindow()
        program = process_name(hwnd) if hwnd else ""
        if not program or program in {"cmd.exe", "powershell.exe", "pwsh.exe", "windowsterminal.exe", "conhost.exe"}:
            return {"kind": "clarify", "message": "Focus a supported application first."}
        if spec.name == "duplicate_tab" and program not in BROWSERS | {"firefox.exe"}:
            return {"kind": "clarify", "message": "Focus a browser tab first."}
        if spec.name in {"duplicate_line", "comment_line", "format_doc", "cmd_palette", "quick_open", "sidebar", "split_editor",
                          "select_next_occurrence", "move_line_up", "move_line_down"} and program != "code.exe":
            return {"kind": "clarify", "message": "Focus the VS Code editor first."}
        if spec.name in {"delete_key", "delete_word", "backspace", "enter", "insert_page_break"} and program not in {
            "notepad.exe", "winword.exe", "wordpad.exe", "excel.exe", "powerpnt.exe",
        }:
            return {"kind": "clarify", "message": "Use that editing shortcut in Notepad or Office."}
        if hwnd != win32gui.GetForegroundWindow():
            return {"kind": "clarify", "message": "Window changed. Repeat the command."}
        if spec.kind == "move":
            x, y = win32api.GetCursorPos()
            win32api.SetCursorPos((x + spec.dx, y + spec.dy))
        elif spec.kind == "key":
            _key_combo(spec.keys, spec.repeat)
            if spec.name in {"select_line", "duplicate_tab"}:
                if hwnd != win32gui.GetForegroundWindow():
                    return {"kind": "clarify", "message": "Window changed. Stopped the shortcut."}
                _key_combo((VK_SHIFT, VK_END) if spec.name == "select_line" else (VK_MENU, VK_RETURN))
        elif spec.kind == "scroll":
            _scroll(vertical=spec.dy, horizontal=spec.dx)
        elif spec.kind == "click":
            _mouse_click(spec.button, spec.clicks)
        elif spec.kind == "text":
            _type_unicode(spec.text)
        return {"kind": "input", "message": spec.label}
    except Exception:
        return {"kind": "error", "message": "Could not send that input action to the active window."}
