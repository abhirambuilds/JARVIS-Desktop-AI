"""App & window privacy blacklist inspired by Open Skydive.

Prevents sensitive apps (password managers, banking sites, private browser
windows, or user-added titles/processes) from being captured in screenshots,
OCR queries, screen annotations, or MCP bridge calls.
"""

import json
import os
from pathlib import Path
import threading

import psutil
import pywintypes
import win32gui
import win32process

DEFAULT_BLOCKED_KEYWORDS = (
    "1password",
    "bitwarden",
    "keepass",
    "lastpass",
    "dashlane",
    "nordpass",
    "keychain",
    "incognito",
    "inprivate",
    "private browsing",
    "banking",
    "online bank",
    "paypal",
    "upi",
    "credential manager",
    "windows security",
    "wallet",
    "metamask",
    "seed phrase",
    "authenticator",
)

DEFAULT_BLOCKED_PROCESSES = (
    "1password.exe",
    "bitwarden.exe",
    "keepass.exe",
    "keepassxc.exe",
    "lastpass.exe",
    "credentialuibroker.exe",
)


def _config_path() -> Path:
    if os.getenv("JARVIS_PRIVACY_FILE"):
        return Path(os.environ["JARVIS_PRIVACY_FILE"])
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "Jarvis" / "privacy"
    return base / "blacklist.json"


class PrivacyBlacklist:
    def __init__(self, path: Path | None = None):
        self._lock = threading.RLock()
        self._path = path or _config_path()
        self._custom_keywords: list[str] = []
        self._custom_processes: list[str] = []
        self._enabled = True
        self._load()

    def _load(self) -> None:
        try:
            if not self._path.is_file():
                return
            data = json.loads(self._path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                self._enabled = bool(data.get("enabled", True))
                kws = data.get("customKeywords", data.get("keywords", []))
                procs = data.get("processes", [])
                if isinstance(kws, list):
                    self._custom_keywords = [str(k).strip().lower() for k in kws if str(k).strip()][:64]
                if isinstance(procs, list):
                    self._custom_processes = [str(p).strip().lower() for p in procs if str(p).strip()][:64]
        except (OSError, ValueError, TypeError):
            pass

    def _save(self) -> None:
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "enabled": self._enabled,
                "customKeywords": self._custom_keywords,
                "processes": self._custom_processes,
            }
            tmp = self._path.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            tmp.replace(self._path)
        except OSError:
            pass

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "enabled": self._enabled,
                "defaultKeywords": list(DEFAULT_BLOCKED_KEYWORDS),
                "defaultProcesses": list(DEFAULT_BLOCKED_PROCESSES),
                "customKeywords": list(self._custom_keywords),
                "customProcesses": list(self._custom_processes),
            }

    def set_enabled(self, enabled: bool) -> dict:
        with self._lock:
            self._enabled = bool(enabled)
            self._save()
            return self.snapshot()

    def add_keyword(self, keyword: str) -> dict:
        clean = keyword.strip().lower()[:64]
        if not clean:
            raise ValueError("Enter an app or title keyword.")
        with self._lock:
            if clean not in self._custom_keywords and clean not in DEFAULT_BLOCKED_KEYWORDS:
                self._custom_keywords.append(clean)
                self._custom_keywords = self._custom_keywords[:64]
                self._save()
            return self.snapshot()

    def remove_keyword(self, keyword: str) -> dict:
        clean = keyword.strip().lower()
        with self._lock:
            self._custom_keywords = [k for k in self._custom_keywords if k != clean]
            self._save()
            return self.snapshot()

    def matches_window(self, title: str, process_name: str = "") -> str | None:
        """Return the matched rule label if this window must stay redacted/blocked."""
        with self._lock:
            if not self._enabled:
                return None
            t = (title or "").lower()
            p = (process_name or "").lower()
            for proc in (*DEFAULT_BLOCKED_PROCESSES, *self._custom_processes):
                if proc and p == proc:
                    return proc
            for kw in (*DEFAULT_BLOCKED_KEYWORDS, *self._custom_keywords):
                if kw and (kw in t or kw in p):
                    return kw
            return None

    def blocked(self, hwnd: int) -> bool:
        pid = win32process.GetWindowThreadProcessId(hwnd)[1]
        try:
            process = psutil.Process(pid).name()
        except psutil.Error:
            process = ""
        return bool(self.matches_window(win32gui.GetWindowText(hwnd), process))

    def check_visible_windows(self) -> list[dict]:
        """Inspect currently visible top-level windows against the privacy blacklist."""
        hits: list[dict] = []

        def visit(hwnd, _):
            try:
                if not win32gui.IsWindowVisible(hwnd) or win32gui.IsIconic(hwnd):
                    return
                title = win32gui.GetWindowText(hwnd)
                pid = win32process.GetWindowThreadProcessId(hwnd)[1]
                proc = ""
                try:
                    proc = psutil.Process(pid).name().lower()
                except (psutil.Error, pywintypes.error):
                    pass
                rule = self.matches_window(title, proc)
                if rule:
                    rect = win32gui.GetWindowRect(hwnd)
                    hits.append({
                        "rule": rule,
                        "process": proc,
                        "rect": {"x": rect[0], "y": rect[1], "r": rect[2], "b": rect[3]},
                        "foreground": hwnd == win32gui.GetForegroundWindow(),
                    })
            except pywintypes.error:
                return

        try:
            win32gui.EnumWindows(visit, None)
        except pywintypes.error:
            raise RuntimeError("Cannot check window privacy") from None
        return hits
