"""Explicit launch/search commands only. Model output never enters this module."""

from dataclasses import dataclass
import os
from pathlib import Path
import re
import subprocess
import threading
import time
from urllib.parse import urlencode

import pythoncom
import pywintypes
import win32con
from windows_control import focus_window, control, MEDIA_ALIASES, media_command, study_window
from win32com.shell import shell, shellcon

from routing import PROTECTED


@dataclass(frozen=True)
class Target:
    name: str
    aliases: tuple[str, ...]
    url: str = ""
    package: str = ""
    program: str = ""


TARGETS = (
    Target("Google", ("google", "google search"), "https://www.google.com/"),
    Target("Chrome", ("chrome", "google chrome", "browser"), program="chrome"),
    Target("ChatGPT", ("chatgpt", "chat gpt", "chat g p t", "chatgpt classic"),
           "https://chatgpt.com/", "OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0!ChatGPT"),
    Target("ChatGPT web", ("chatgpt web", "chat gpt web", "chatgpt.com"), "https://chatgpt.com/"),
    Target("Claude", ("claude",), "https://claude.ai/", "Claude_pzs8sxrjxfjjc!Claude"),
    Target("WhatsApp", ("whatsapp", "whats app", "what's app", "what app", "whatsap", "what sap",
                        "whats up", "what's up", "whats-app", "what’s app"), "https://web.whatsapp.com/",
           "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"),
    Target("Gmail", ("mail", "gmail", "g mail", "google mail", "email"), "https://mail.google.com/"),
    Target("YouTube", ("youtube", "you tube"), "https://www.youtube.com/"),
    Target("Google Calendar", ("calendar", "google calendar"), "https://calendar.google.com/"),
    Target("Chess.com", ("chess", "chess.com", "chess dot com", "chess com"), "https://www.chess.com/"),
    Target("File Explorer", ("explorer", "file explorer", "files", "windows explorer"), program="explorer"),
    Target("VS Code", ("vs code", "v s code", "visual studio code", "vscode"), program="code"),
    Target("Calculator", ("calculator", "calc"), program="calculator"),
    Target("Notepad", ("notepad", "note pad"), program="notepad"),
    Target("PowerPoint", ("powerpoint", "power point", "microsoft powerpoint", "ms powerpoint"), program="powerpoint"),
    Target("Paint", ("paint", "microsoft paint", "ms paint"), program="paint"),
    Target("Word", ("word", "microsoft word", "ms word"), program="word"),
    Target("Excel", ("excel", "microsoft excel", "ms excel"), program="excel"),
    Target("Edge", ("edge", "microsoft edge"), program="edge"),
    Target("Google Drive", ("google drive", "drive"), "https://drive.google.com/"),
    Target("Google Maps", ("google maps", "maps"), "https://maps.google.com/"),
    Target("GitHub", ("github", "git hub"), "https://github.com/"),
    Target("Gemini", ("gemini", "google gemini"), "https://gemini.google.com/"),
    Target("LinkedIn", ("linkedin", "linked in"), "https://www.linkedin.com/"),
    Target("Spotify", ("spotify",), "https://open.spotify.com/"),
    Target("Study material", ("study material", "lecture notes", "lecture slides", "pdf", "ppt", "slides"),
           program="picker"),
)
ALIASES = {name: target for target in TARGETS for name in target.aliases}
GOOGLE = ALIASES["google"]
SEARCH = re.compile(
    r"(?i)^(?:(?:open|launch|go to) (?:google(?: chrome)?|chrome)(?:[, ]+and)?[, ]+)?"
    r"(?:search(?: (?:on )?google)?(?: for)?|google(?: search)?(?: for)?)(?:[\s,:]+(.+))?$")
TRAILING_YOUTUBE = re.compile(r"(?i)^(?:search(?: for)?\s+|find\s+|look up\s+)?(.+?)\s+(?:on|in)\s+you ?tube$")
TRAILING_GOOGLE = re.compile(r"(?i)^(?:search(?: for)?\s+|find\s+|look up\s+)?(.+?)\s+(?:on|in)\s+google$")
FILLER_PREFIX = re.compile(
    r"(?i)^(?:(?:uh|um|now|ok|okay|alright|all right|so|then|well|and|actually|hey|hi|hello)[, ]+)*"
    r"(?:(?:can|could|would|will) you (?:please |kindly |just )?)?(?:please[, ]+|kindly[, ]+|just[, ]+)*"
)
TRAILING_VOCATIVE = re.compile(
    r"(?i)(?:[, ]+(?:please|for me|right now))+$"
)
_VOCATIVE_END = re.compile(r"(?i)(?:,\s*|\s+)(?:jarvis|jervis|jarves|friday|fri day|fryday)(?:\s+ji)?$")
LAUNCH = re.compile(r"(?i)^(?:open(?: up)?|launch|start|go to|switch (?:back )?to|bring (?:up|back)|focus)(?: (.+))?$")


@dataclass(frozen=True)
class Command:
    target: Target | None = None
    query: str = ""
    clarification: str = ""
    verb: str = "open"


def _clean_phrase(text):
    clean = " ".join(text.split()).strip(" .!?")
    clean = FILLER_PREFIX.sub("", clean).strip(" ,")
    clean = TRAILING_VOCATIVE.sub("", clean).strip(" ,")
    if not re.match(r"(?i)^(?:hide|quit|exit|stop|switch (?:off|to)|shut down|power off|talk to|use|change to|hello|hi|hey)\b", clean):
        clean = _VOCATIVE_END.sub("", clean).strip(" ,")
    return clean


def parse_command(text):
    clean = _clean_phrase(text)
    if not clean:
        return None
    youtube = re.fullmatch(r"(?i)(?:search (?:on )?youtube (?:for )?|find on youtube )(.+)", clean)
    if youtube:
        if PROTECTED.search(youtube[1]):
            return Command(clarification="Remove private details before searching.")
        return Command(ALIASES["youtube"], youtube[1].strip())
    trail_yt = TRAILING_YOUTUBE.fullmatch(clean)
    if trail_yt and not re.match(r"(?i)^(?:open|close|minimi[sz]e|maximi[sz]e|restore|focus|how|what|why|when|where|who|search (?:on )?google\b|google )\b", clean):
        query = trail_yt[1].strip(" ,:")
        if query and not PROTECTED.search(query):
            return Command(ALIASES["youtube"], query)
    search = SEARCH.fullmatch(clean)
    if search:
        query = (search[1] or "").strip()
        query = re.sub(r"(?i)\s+(?:on|in)\s+google$", "", query).strip(" ,:")
        if not query or query.lower() in {"for", "google", "on google"}:
            return Command(clarification="What should I search for? Say search Google for, followed by the topic.")
        if PROTECTED.search(query):
            return Command(clarification="That search looks sensitive. Remove private details before searching.")
        return Command(GOOGLE, query)
    trail_gg = TRAILING_GOOGLE.fullmatch(clean)
    if trail_gg and not re.match(r"(?i)^(?:open|close|minimi[sz]e|maximi[sz]e|restore|focus|how|what|why|when|where|who|search (?:on )?you ?tube\b)\b", clean):
        query = trail_gg[1].strip(" ,:")
        if query and not PROTECTED.search(query):
            return Command(GOOGLE, query)
    operation = re.fullmatch(r"(?i)(close|quit|exit|shut down|switch off|minimi[sz]e|maximi[sz]e|restore|focus|switch (?:back )?to) (.+)", clean)
    verb = "open"
    if operation:
        verb = operation[1].lower().replace("ise", "ize")
        if verb in ("quit", "exit", "switch off", "shut down"):
            verb = "close"
        if verb.startswith("switch "):
            verb = "focus"
        clean = "open " + operation[2]
    launch = LAUNCH.fullmatch(clean)
    if not launch:
        return None
    name = re.sub(r"^(?:the |my |a )", "", (launch[1] or "").lower())
    if name not in ALIASES:
        name = name.removesuffix(" app")
    if name in {"code", "studio", "chat", "messages", "google apps", ""}:
        return Command(clarification="Which app? Try ChatGPT, VS Code, Gmail or WhatsApp.")
    target = ALIASES.get(name)
    if not target:
        return Command(clarification="I don't recognize that destination. Try a name from the app list.")
    return Command(target, verb=verb)


def destination(command):
    if command.query and command.target.name == "YouTube":
        return "https://www.youtube.com/results?" + urlencode({"search_query": command.query})
    if command.query:
        return "https://www.google.com/search?" + urlencode({"q": command.query})
    return command.target.url


def program_paths():
    windows = Path(os.environ["SystemRoot"])
    programs = [Path(os.environ[name]) for name in ("ProgramFiles","ProgramFiles(x86)") if name in os.environ]
    local = Path(os.environ["LOCALAPPDATA"])
    return {
        "chrome": [p / "Google/Chrome/Application/chrome.exe" for p in [*programs, local]],
        "code": [p / "Microsoft VS Code/Code.exe" for p in [local / "Programs", *programs]],
        "powerpoint": [p / "Microsoft Office/root/Office16/POWERPNT.EXE" for p in programs],
        "word": [p / "Microsoft Office/root/Office16/WINWORD.EXE" for p in programs],
        "excel": [p / "Microsoft Office/root/Office16/EXCEL.EXE" for p in programs],
        "edge": [p / "Microsoft/Edge/Application/msedge.exe" for p in programs],
        "paint": [windows / "System32/mspaint.exe", local / "Microsoft/WindowsApps/mspaint.exe"],
        "calculator": [windows / "System32/calc.exe"],
        "notepad": [windows / "System32/notepad.exe"],
        "explorer": [windows / "explorer.exe"],
    }


def executable(program):
    return next((p for p in program_paths()[program] if p.is_file()), None)


def open_package(app_id):
    pythoncom.CoInitialize()
    try:
        try:
            pidl, _ = shell.SHParseDisplayName("shell:AppsFolder\\" + app_id, 0)
        except pythoncom.com_error:
            return False
        shell.ShellExecuteEx(fMask=shellcon.SEE_MASK_IDLIST, lpIDList=pidl, nShow=win32con.SW_SHOWNORMAL)
        return True
    finally:
        pythoncom.CoUninitialize()


def launch(command):
    target = command.target
    if command.verb != "open":
        return control(target, command.verb)
    if target.package and open_package(target.package):
        return "Opening " + target.name + "."
    url = destination(command)
    program = "chrome" if url else target.program
    if not url and focus_window(program):
        return target.name + " is in front."
    path = executable(program)
    env = {name:value for name,value in os.environ.items() if name.upper() not in {"GROQ_API_KEY", "JARVIS_PARENT"}}
    if path:
        subprocess.Popen([str(path), *([url] if url else [])], shell=False, env=env,
                         cwd=str(path.parent), stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    elif url:
        os.startfile(url)
    else:
        raise FileNotFoundError
    return "Searching " + target.name + "." if command.query else "Opening " + target.name + "."


class DesktopActions:
    def __init__(self):
        self.lock = threading.Lock()
        self.last = None
        self.study_file = None
        self.completed = 0.

    def run(self, text, preview=False):
        cleaned = _clean_phrase(text)
        # Parse every destination before dispatching a multi-app request (handles Oxford commas & dedupes repeats).
        batch = re.fullmatch(r"(?i)(open|close|minimize|maximize|restore) (.+)", cleaned)
        if batch and not SEARCH.fullmatch(cleaned) and not re.search(r"(?i)\bsearch\b", cleaned):
            names = [n.strip(" ,") for n in re.split(r"(?i)(?:,\s*and\s+|\s+and\s+|,\s*)", batch[2]) if n.strip(" ,")]
            if 1 < len(names) <= 4:
                requests = [batch[1] + " " + name for name in names]
                parsed = [parse_command(item) for item in requests]
                if all(c and c.target and not c.query and c.target.program != "picker" for c in parsed):
                    seen = set()
                    deduped = []
                    for req, cmd in zip(requests, parsed):
                        if cmd.target.name not in seen:
                            seen.add(cmd.target.name)
                            deduped.append(req)
                    results = [self.single(item, preview) for item in deduped]
                    return {"kind":"batch","message":" ".join(r["message"] for r in results)}
                unknown = [n for n, c in zip(names, parsed) if not c or not c.target]
                if unknown:
                    return {"kind":"clarify","message":"I didn't recognize " + ", ".join(unknown) + ". No apps were changed."}
        return self.single(cleaned, preview)

    def single(self, text, preview):
        key = text.strip(" .!?").lower()
        if key in MEDIA_ALIASES:
            return {"kind":"preview" if preview else "media",
                    "message":"Preview only. " + key if preview else media_command(key)}
        command = parse_command(text)
        if command is None:
            return {"kind":"question"}
        if command.clarification:
            return {"kind":"clarify", "message":command.clarification}
        name = command.target.name
        if preview:
            detail = ("Search " + name + " for “" + command.query + "”" if command.query
                      else command.verb.capitalize() + " " + name)
            return {"kind":"preview","target":name,"verb":command.verb,"message":"Preview only. " + detail + "."}
        if command.target.program == "picker":
            if command.verb == "open":
                return {"kind":"picker"}
            try:
                return {"kind":"window","message":study_window(self.study_file, command.verb)}
            except (OSError, RuntimeError, pywintypes.error):
                return {"kind":"error","message":"I could not verify the active document."}
        with self.lock:
            # Remember only a process-local hash for immediate duplicate suppression.
            fingerprint = hash(command)
            if self.last == fingerprint and time.monotonic() - self.completed < 2:
                return {"kind":"duplicate", "message":"I just requested that."}
            try:
                message = launch(command)
            except FileNotFoundError:
                return {"kind":"error","message":name + " was not found on this computer."}
            except (OSError, pywintypes.error, pythoncom.com_error):
                return {"kind":"error","message":"Windows could not open or focus " + name + ". Check the taskbar."}
            self.last, self.completed = fingerprint, time.monotonic()
            return {"kind":"launch","target":name,"verb":command.verb,"message":message}
