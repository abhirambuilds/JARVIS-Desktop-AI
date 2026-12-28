"""Phase 06 centralized intent recognition, validation, and safe execution.

Separates:
  1. Transcription (upstream: command_speech / workload)
  2. Intent recognition (deterministic fast path + optional validated local LLM)
  3. Entity extraction (canonical TARGETS registry, preserved queries/numbers/math)
  4. Validation (strict Pydantic schema, untrusted-source firewall, safety gates)
  5. Execution (delegated to existing DesktopActions; never executes raw model text)
"""

from dataclasses import dataclass, field
from difflib import SequenceMatcher
import re
import time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from desktop_actions import ALIASES, TARGETS, DesktopActions, parse_command
from routing import PROTECTED, clock_reply, safe_math_reply, unsupported_realtime_reply
from session_memory import SessionMemory
from windows_control import MEDIA_ALIASES

IntentType = Literal[
    "app_control",
    "batch_app_control",
    "search",
    "camera_control",
    "voice_control",
    "system_info",
    "media_control",
    "memory_control",
    "correction",
    "question",
    "clarify",
    "negated",
    "approval",
    "cancel",
    "ignored",
]
SourceType = Literal["user_voice", "user_text", "model_output", "document", "webpage"]

ALLOWED_SOURCES = frozenset({"user_voice", "user_text"})
ALLOWED_APP_ACTIONS = frozenset({"open", "close", "focus", "minimize", "maximize", "restore"})
ALLOWED_CAMERA_ACTIONS = frozenset({"halo", "normal", "camOn", "camOff", "preview", "noPreview", "retry", "takePhoto"})
ALLOWED_VOICE_ACTIONS = frozenset({
    "wake", "sleep", "mute", "hide", "stop", "quit", "guide", "dismiss", "apps", "tasks", "tools", "skip",
    "fullscreen", "exitFullscreen",
})
DESTRUCTIVE_APP_ACTIONS = frozenset({"close"})
CONFIRMABLE_VOICE_ACTIONS = frozenset({"quit"})

TARGET_NAMES = frozenset(target.name for target in TARGETS)

# Sort aliases longest-first so "chatgpt web" matches before "chatgpt" and "google drive" before "google".
_SORTED_ALIASES = sorted(ALIASES.keys(), key=len, reverse=True)
_ALIAS_PATTERN = "|".join(re.escape(alias) for alias in _SORTED_ALIASES)

_WAKE_PREFIX = re.compile(
    r"(?i)^(?:(?:hey|hi|hello|okay|ok)[, ]+)?(?:(?:wake|make|back|pick|take|break)[ -]?up[, ]+|makeup[, ]+)?"
    r"(?:jarvis|jervis|jarves|jar vis|jarvs|jaarvis|jarvest|jarvous|jarvish|jarviz|jharvis|charvis|jarvice|jarvys|jarbis|yarvis|friday|fri day|fryday|fridey|fright day|fraiday)\b[\s,.!?:-]*"
    r"(?:(?:wake|make)[ -]?up\b[\s,.!?:-]*)?"
)
_POLITE_PREFIX = re.compile(
    r"(?i)^(?:(?:uh|um|now|ok|okay|alright|all right|so|then|well|and|actually|one second|just a second|hold on)[, ]+)*"
    r"(?:(?:can|could|would|will) you (?:please |kindly |just )?|"
    r"(?:please|kindly|just) )*"
)
_POLITE_SUFFIX = re.compile(
    r"(?i)(?:[, ]+(?:please|for me|right now|now|if you can|yaar|bro|buddy|thanks|thank you))+$"
)
_VOCATIVE_SUFFIX = re.compile(
    r"(?i)(?:,\s*|\s+)(?:jarvis|jervis|jarves|jar vis|jarvs|jaarvis|friday|fri day|fryday|fridey|fraiday)(?:\s+ji)?$"
)

# Questions *about* commands or capabilities must never execute actions.
_META_QUESTION = re.compile(
    r"(?i)^(?:how (?:do|can|would|should|to) i\b|"
    r"how (?:does|do) (?:jarvis|friday|you|the app|halo desk)\b|"
    r"what (?:is|are) the commands?\b|"
    r"what command(?:s)? (?:opens?|closes?|launches?|starts?|stops?|activates?)\b|"
    r"what does (?:[\w\s]+?) do\b|"
    r"why (?:should|would|do) i\b|"
    r"when (?:should|would) i\b|"
    r"is it possible to\b|"
    r"explain how to\b|"
    r"tell me how to\b|"
    r"can you explain\b|"
    r"could you explain\b|"
    r"teach me how to\b|"
    r"walk me through\b)"
)

# Explicit negation must block action execution immediately.
_NEGATION = re.compile(
    r"(?i)(?:^(?:please |kindly |just |actually )?(?:do not|don't|dont|never(?! ?mind\b)|stop don't|no do not|no don't|"
    r"i do not want to|i don't want to|i dont want to|i would rather not|i wouldn't like to|"
    r"not now|avoid)\b|"
    r"\b(?:do not|don't|dont) (?:open|launch|start|close|quit|exit|shut down|turn off|switch off|"
    r"minimize|maximize|restore|search|activate|mute|hide|delete|send|run|go to|skip)\b|"
    r"^(?:no|not) (?:that|this|chrome|edge|whatsapp|gmail|youtube|calculator|notepad|halo desk)\b)"
)

_APPROVAL = re.compile(
    r"(?i)^(?:(?:uh|um|okay|ok|well) )?"
    r"(?:yes(?:,? (?:please(?: confirm)?|confirmed?|confirm(?: it)?|go ahead|do it|proceed))?|"
    r"yeah(?:,? confirm(?: it)?)?|yep(?:,? confirm(?: it)?)?|"
    r"sure(?:,? confirm(?: it)?)?|"
    r"okay confirm(?: it)?|ok confirm(?: it)?|"
    r"confirm(?: yes| it|ed)?|go ahead|proceed|do it|approved?)$"
)
_CANCEL = re.compile(r"(?i)^(?:cancel(?: it)?|never ?mind|forget it|discard|abort|leave it|drop it)$")

# Corrections referencing the previous turn.
_CORRECTION_PREFIX = re.compile(
    r"(?i)^(?:(?:oh|no|wait|actually|oops|sorry|my bad)[, ]+)*"
    r"(?:i meant(?: to say)?|make that|change (?:that|it) to|instead(?: of [^,]+)?|"
    r"no not [^,]+[, ]+|not [^,]+[, ]+)(.+)$"
)
_CORRECTION_SHORT = re.compile(
    r"(?i)^(?:sorry|oops|actually|no)[, ]+(" + _ALIAS_PATTERN + r"|(?:open|close|minimi[sz]e|maximi[sz]e|restore|focus)(?: (?:it|that|that one))?)$"
)

# Ambiguous/incomplete pronouns and generic nouns.
_AMBIGUOUS_OBJECT = re.compile(
    r"(?i)^(?:that|this|it|that one|this one|the first one|first one|the first app|first app|"
    r"the previous one|previous one|the last one|last one|the other one|other one|"
    r"that window|this window|the window|the app|the program|the application|an app|something|anything|this tab|that tab|the tab|them)$"
)

# Natural action verb phrases (including common Indian English phrasings).
_OPEN_PHRASE = re.compile(
    r"(?i)^(?:i (?:want|would like|need|wish) to (?:use|open|launch|start|check|visit|go to|access|see)|"
    r"i(?:'d| would) like(?: to(?: (?:use|open|launch|check|visit|go to))?)?|"
    r"i (?:want|need)|"
    r"let me (?:use|open|check|see|launch)|"
    r"let(?:'s| us) (?:use|open|launch|go to)|"
    r"help me (?:open|launch|start|find)|"
    r"(?:get|fetch|grab|pull up|pop open|fire up|start up|bring up|bring back|launch|open(?: up)?|go(?: over)? to|"
    r"visit|hop (?:over )?to|take me to|head to|put on|check(?: my)?|show(?: me)?(?: my)?|run|start|use))\s+(.+)$"
)
_CLOSE_PHRASE = re.compile(
    r"(?i)^(?:close(?: out| off| down)?|shut(?: down)?|exit|quit|turn off|switch off|kill|end|dismiss)\s+(.+)$"
)
_FOCUS_PHRASE = re.compile(
    r"(?i)^(?:switch(?: back)? to|focus(?: on)?|go back to|return to|bring .+ to the front|show)\s+(.+)$"
)
_MINIMIZE_PHRASE = re.compile(r"(?i)^(?:minimi[sz]e|hide|shrink|tuck away)\s+(.+)$")
_MAXIMIZE_PHRASE = re.compile(r"(?i)^(?:maximi[sz]e|expand|full ?screen)\s+(.+)$")
_RESTORE_PHRASE = re.compile(
    r"(?i)^(?:restore|unminimi[sz]e)\s+(.+)$|^bring\s+(.+?)\s+back$"
)
_SEARCH_SAME = re.compile(
    r"(?i)^(?:search|look up|find)(?: (?:the )?(?:same thing|same query|this|that|it))?(?: on| in) (youtube|google)$"
)
_FOLLOWUP_PATTERNS = (
    ("simplify", re.compile(r"(?i)^(?:explain (?:it|that) more simply|explain more simply|simplify (?:it|that)|in simpler (?:terms|words)|make it simpler|make it shorter|eli5)$")),
    ("explain_again", re.compile(r"(?i)^(?:explain (?:it|that) again|re[- ]?explain(?: (?:it|that))?)$")),
    ("example", re.compile(r"(?i)^(?:give me an example|show an example|for example|example please|another example)$")),
    ("numerical", re.compile(r"(?i)^(?:what about a numerical(?: problem| example)?|give me a numerical(?: problem| example)?|try a numerical(?: problem)?|solve a numerical(?: example)?|with numbers)$")),
    ("continue", re.compile(r"(?i)^(?:continue|go on|keep going|tell me more|elaborate)$")),
)

_SEARCH_YOUTUBE = re.compile(
    r"(?i)^(?:(?:please )?(?:search|find|look up)(?: on)? youtube(?: for)?|youtube(?: search)?(?: for)?)\s*(.*)$"
)
_SEARCH_YOUTUBE_TRAILING = re.compile(
    r"(?i)^(?:search(?: for)?\s+|find\s+|look up\s+|look for\s+)?(.+?)\s+(?:on|in)\s+you ?tube$"
)
_SEARCH_GOOGLE = re.compile(
    r"(?i)^(?:(?:open|launch|go to) (?:google(?: chrome)?|chrome)(?:[, ]+and)?[, ]+)?"
    r"(?:search(?: (?:on )?google)?(?: for)?|google(?: search)?(?: for)?|look up(?: on google)?(?: for)?|find(?: on google)?(?: for)?)\s*(.*)$"
)
_SEARCH_GOOGLE_TRAILING = re.compile(
    r"(?i)^(?:search(?: for)?\s+|find\s+|look up\s+|look for\s+)?(.+?)\s+(?:on|in)\s+google$"
)

_DESTRUCTIVE_UNKNOWN = re.compile(r"(?i)^(?:delete|remove|erase|format|uninstall|wipe)\b")


class StructuredIntent(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    intent_type: IntentType
    application: str | None = None
    action: str | None = None
    parameters: dict[str, str] = Field(default_factory=dict)
    confidence: float = Field(ge=0.0, le=1.0)
    requires_clarification: bool = False
    requires_confirmation: bool = False
    clarification: str = ""
    source: SourceType = "user_voice"
    parser: Literal["deterministic", "local_model", "firewall"] = "deterministic"


@dataclass
class ConversationContext:
    """Short-lived session context wrapping SessionMemory for corrections & approvals."""
    memory: SessionMemory = field(default_factory=SessionMemory)
    last_intent: StructuredIntent | None = None
    pending_confirmation: StructuredIntent | None = None
    updated_at: float = 0.0
    ttl_seconds: float = 180.0

    def expired(self, now: float | None = None) -> bool:
        if now is not None:
            return self.updated_at > 0 and (now - self.updated_at) > self.ttl_seconds
        return self.memory.updated_at > 0 and (time.monotonic() - self.memory.updated_at) > self.memory.ttl_seconds

    def refresh(self, now: float | None = None) -> None:
        self.memory.expire()
        if self.memory.updated_at == 0.0 and self.expired(now):
            self.last_intent = None
            self.pending_confirmation = None

    def record(self, intent: StructuredIntent, now: float | None = None) -> None:
        current = now or time.monotonic()
        if intent.requires_confirmation:
            self.pending_confirmation = intent
            self.memory.set_pending_approval(intent.model_dump())
            self.updated_at = current
        elif intent.intent_type in {"app_control", "batch_app_control", "correction", "search", "camera_control", "media_control"} and not intent.requires_clarification:
            self.last_intent = intent
            self.pending_confirmation = None
            self.memory.pop_pending_approval()
            self.updated_at = current
        elif intent.intent_type in {"approval", "cancel"}:
            self.pending_confirmation = None
            self.memory.pop_pending_approval()
            self.updated_at = current

    def reset(self) -> None:
        self.memory.clear(preserve_identity=True)
        self.last_intent = None
        self.pending_confirmation = None
        self.updated_at = 0.0


def _strip_chrome(text: str) -> str:
    clean = " ".join(text.split()).strip()
    clean = _WAKE_PREFIX.sub("", clean).strip()
    clean = clean.rstrip("?.!")
    clean = _POLITE_PREFIX.sub("", clean).strip()
    clean = _POLITE_SUFFIX.sub("", clean).strip()
    if not re.match(r"(?i)^(?:hide|quit|exit|stop|switch (?:off|to)|shut down|power off|talk to|use|change to|hello|hi|hey|be quiet|who is)\b", clean):
        clean = _VOCATIVE_SUFFIX.sub("", clean).strip(" ,")
    clean = re.sub(r"(?i)^(?:me|for me)\s+", "", clean).strip()
    return clean


def _phonetic_key(text: str) -> str:
    """Indian-English tolerant phonetic folding for fuzzy command recovery."""
    s = re.sub(r"[^a-z0-9]", "", text.lower())
    for src, dst in (
        ("ph", "f"), ("wh", "v"), ("bh", "b"), ("dh", "d"), ("th", "t"),
        ("gh", "g"), ("kh", "k"), ("zh", "j"), ("sh", "s"), ("ch", "c"),
        ("ck", "k"), ("qu", "k"), ("ee", "i"), ("ea", "i"), ("ie", "i"),
        ("oo", "u"), ("ou", "u"), ("ai", "e"), ("ey", "e"), ("ay", "e"),
        ("w", "v"), ("q", "k"), ("z", "j"), ("x", "ks"),
    ):
        s = s.replace(src, dst)
    s = re.sub(r"c(?=[eiy])", "s", s)
    s = s.replace("c", "k")
    s = re.sub(r"(.)\1+", r"\1", s)
    if len(s) > 3 and s.endswith("e"):
        s = s[:-1]
    return s


_PHONETIC_ALIASES: list[tuple[str, str, object]] = [
    (alias, _phonetic_key(alias), target)
    for alias, target in ALIASES.items()
    if len(alias.replace(" ", "")) >= 4
]


def _fuzzy_resolve_target(name: str):
    """Return (target, best_score, margin) using exact + phonetic SequenceMatcher."""
    key = " ".join(name.lower().split()).strip(" .!?,")
    key = re.sub(r"^(?:the |my |a |an )", "", key).strip()
    key = key.removesuffix(" app").removesuffix(" window").removesuffix(" tab").strip()
    compact = re.sub(r"[^a-z0-9]", "", key)
    if len(compact) < 4:
        return None, 0.0, 0.0
    p_key = _phonetic_key(key)
    scores_by_name: dict[str, tuple[float, object]] = {}
    for alias, p_alias, target in _PHONETIC_ALIASES:
        raw_ratio = SequenceMatcher(None, key, alias).ratio()
        compact_ratio = SequenceMatcher(None, compact, re.sub(r"[^a-z0-9]", "", alias)).ratio()
        phon_ratio = SequenceMatcher(None, p_key, p_alias).ratio()
        score = max(raw_ratio, compact_ratio, phon_ratio)
        prev = scores_by_name.get(target.name)
        if not prev or score > prev[0]:
            scores_by_name[target.name] = (score, target)
    ranked = sorted(scores_by_name.values(), key=lambda pair: pair[0], reverse=True)
    if not ranked:
        return None, 0.0, 0.0
    best_score, best_target = ranked[0]
    second_score = ranked[1][0] if len(ranked) > 1 else 0.0
    return best_target, best_score, best_score - second_score


def _resolve_target(name: str):
    key = " ".join(name.lower().split()).strip(" .!?,")
    key = re.sub(r"^(?:the |my |a |an )", "", key).strip()
    if key in ALIASES:
        return ALIASES[key]
    trimmed = key.removesuffix(" app").removesuffix(" window").removesuffix(" tab").strip()
    return ALIASES.get(trimmed)


def _match_camera(norm: str) -> StructuredIntent | None:
    if re.fullmatch(
        r"(?:(?:activate|open|start|enable|launch|switch on|turn on|put on|go to|switch to) )?(?:halo|holo|hollow|hallow|hello|entity) ?(?:desk|mode)|"
        r"entity mode|halo|halodesk|holodesk",
        norm,
    ):
        return StructuredIntent(intent_type="camera_control", action="halo", confidence=0.95)
    if re.fullmatch(
        r"(?:activate|open|start|turn on|switch on|put on|enable) (?:the )?(?:cam|camera|webcam|hand control)|(?:cam|camera) on",
        norm,
    ):
        return StructuredIntent(intent_type="camera_control", action="camOn", confidence=0.95)
    if re.fullmatch(
        r"(?:deactivate|turn off|switch off|close|exit|disable|stop) (?:the )?(?:cam|camera|webcam|hand control)|(?:cam|camera) off",
        norm,
    ):
        return StructuredIntent(intent_type="camera_control", action="camOff", confidence=0.95)
    if re.fullmatch(
        r"(?:return to |go to |switch to )?(?:normal|desktop) mode|"
        r"(?:deactivate|exit|close|disable|turn off|switch off|stop) (?:halo|holo|hollow|hallow|entity) ?(?:desk|mode)",
        norm,
    ):
        return StructuredIntent(intent_type="camera_control", action="normal", confidence=0.95)
    if re.fullmatch(r"hide (?:the )?(?:camera )?preview|hide (?:the )?camera", norm):
        return StructuredIntent(intent_type="camera_control", action="noPreview", confidence=0.95)
    if re.fullmatch(r"(?:show|sho|sure|shore|so|showed) (?:the )?(?:camera )?preview|show (?:the )?camera", norm):
        return StructuredIntent(intent_type="camera_control", action="preview", confidence=0.95)
    if re.fullmatch(r"(?:retry|restart|reconnect) (?:the )?camera", norm):
        return StructuredIntent(intent_type="camera_control", action="retry", confidence=0.95)
    if re.fullmatch(
        r"(?:take|capture|snap|click)(?: me)?(?: a| my)? (?:photo|picture|selfie|pic|snapshot)(?: of me)?|"
        r"(?:take|click) my (?:photo|picture|pic)",
        norm,
    ):
        return StructuredIntent(intent_type="camera_control", action="takePhoto", confidence=0.96)
    # Fuzzy phonetic recovery for Halo Mode / Activate Cam commands.
    if re.search(r"\b(?:activate|open|start|turn on)\b", norm):
        if any(SequenceMatcher(None, norm, cand).ratio() >= 0.80 for cand in (
            "activate halo desk", "activate halo mode", "activate entity mode",
        )):
            return StructuredIntent(intent_type="camera_control", action="halo", confidence=0.83, parameters={"predicted": "true"})
        if any(SequenceMatcher(None, norm, cand).ratio() >= 0.82 for cand in (
            "activate cam", "activate camera", "open camera", "turn on camera",
        )):
            return StructuredIntent(intent_type="camera_control", action="camOn", confidence=0.84, parameters={"predicted": "true"})
    return None


def _match_voice(norm: str) -> StructuredIntent | None:
    if re.fullmatch(r"(?:go to )?sleep|stand ?by", norm):
        return StructuredIntent(intent_type="voice_control", action="sleep", confidence=0.96)
    if re.fullmatch(r"wake up", norm):
        return StructuredIntent(intent_type="voice_control", action="wake", confidence=0.95)
    if re.fullmatch(r"mute (?:the )?(?:mic|microphone|mike)|turn off (?:the )?(?:mic|microphone)", norm):
        return StructuredIntent(intent_type="voice_control", action="mute", confidence=0.96)
    if re.fullmatch(r"background mode|hide (?:jarvis|friday|window)|return to background|go to (?:the )?background", norm):
        return StructuredIntent(intent_type="voice_control", action="hide", confidence=0.95)
    if re.fullmatch(r"(?:stop|stop speaking|be quiet)(?: (?:jarvis|friday))?", norm):
        return StructuredIntent(intent_type="voice_control", action="stop", confidence=0.97)
    if re.fullmatch(r"(?:switch off|power off|shut down|exit|quit)(?: (?:jarvis|friday))?", norm):
        return StructuredIntent(
            intent_type="voice_control",
            action="quit",
            confidence=0.92,
            requires_confirmation=True,
            clarification="Exit JARVIS? Say yes, confirm or cancel.",
        )
    if re.fullmatch(r"skip (?:opening|intro|startup)", norm):
        return StructuredIntent(intent_type="voice_control", action="skip", confidence=0.96)
    if re.fullmatch(
        r"(?:(?:go|enter|make(?: (?:the )?screen)?|switch to|enable|turn on|put(?: it)? (?:in|into)) )?full ?screen(?: mode)?",
        norm,
    ):
        return StructuredIntent(intent_type="voice_control", action="fullscreen", confidence=0.96)
    if re.fullmatch(
        r"(?:remove|exit|leave|close|disable|turn off|stop|cancel|quit)(?: the)? full ?screen(?: mode)?|"
        r"un ?full ?screen|normal screen|windowed mode",
        norm,
    ):
        return StructuredIntent(intent_type="voice_control", action="exitFullscreen", confidence=0.96)
    if re.fullmatch(
        r"(?:show|display|list|open)(?: me)?(?: all)?(?: the| my| your)?(?: available| voice)? (?:commands?|menu|guide)|"
        r"what can you do|command list|voice commands|commands?",
        norm,
    ):
        return StructuredIntent(intent_type="voice_control", action="guide", confidence=0.95)
    if re.fullmatch(r"(?:hide|close|dismiss)(?: the)? (?:commands?|command list|guide)", norm):
        return StructuredIntent(intent_type="voice_control", action="dismiss", confidence=0.95)
    if re.fullmatch(r"(?:show )?app commands?|show apps", norm):
        return StructuredIntent(intent_type="voice_control", action="apps", confidence=0.95)
    if re.fullmatch(r"(?:show )?task commands?|show tasks", norm):
        return StructuredIntent(intent_type="voice_control", action="tasks", confidence=0.95)
    if re.fullmatch(r"(?:show )?(?:halo|gesture) commands?", norm):
        return StructuredIntent(intent_type="voice_control", action="tools", confidence=0.95)
    return None


def _handle_correction(body: str, context: ConversationContext | None, source: SourceType) -> StructuredIntent | None:
    if not context or context.expired() or not context.last_intent:
        return None
    prev = context.last_intent
    clean = body.strip(" .!?,")
    norm = re.sub(r"[^a-z0-9]+", " ", clean.lower()).strip()

    # Action-only correction on the previous app: "Sorry, minimize it." / "I meant close it."
    action_match = re.fullmatch(r"(?i)(open|close|minimi[sz]e|maximi[sz]e|restore|focus)(?: (?:it|that|that one|the app))?", clean)
    if action_match and prev.application:
        new_action = action_match[1].lower().replace("ise", "ize")
        return StructuredIntent(
            intent_type="correction",
            application=prev.application,
            action=new_action,
            parameters={"replaced_action": prev.action or ""},
            confidence=0.91,
            requires_confirmation=new_action in DESTRUCTIVE_APP_ACTIONS,
            clarification=f"Close {prev.application}?" if new_action in DESTRUCTIVE_APP_ACTIONS else "",
            source=source,
        )

    # Target replacement: "Sorry, I meant Edge." / "Actually, open Edge."
    stripped_target = re.sub(r"(?i)^(?:open|launch|use|close|focus|switch to|minimi[sz]e|maximi[sz]e|restore)\s+", "", clean)
    target = _resolve_target(stripped_target)
    if target and prev.intent_type in {"app_control", "correction"}:
        verb_match = re.match(r"(?i)^(open|launch|use|close|focus|switch to|minimi[sz]e|maximi[sz]e|restore)\b", clean)
        new_action = (
            verb_match[1].lower().replace("ise", "ize").replace("launch", "open").replace("use", "open").replace("switch to", "focus")
            if verb_match else (prev.action or "open")
        )
        return StructuredIntent(
            intent_type="correction",
            application=target.name,
            action=new_action,
            parameters={"replaced_application": prev.application or ""},
            confidence=0.92,
            source=source,
        )

    # Search query replacement: "Sorry, I meant linear algebra."
    if prev.intent_type == "search" and norm and not PROTECTED.search(clean):
        return StructuredIntent(
            intent_type="correction",
            application=prev.application or "Google",
            action="search",
            parameters={"query": clean, "replaced_query": prev.parameters.get("query", "")},
            confidence=0.86,
            source=source,
        )
    return None


def recognize_intent(
    text: str,
    context: ConversationContext | None = None,
    source: SourceType = "user_voice",
) -> StructuredIntent:
    """Fast deterministic intent recognition with strict untrusted-source firewall."""
    # Requirement 14: never treat model outputs, documents, or web pages as authorized commands.
    if source not in ALLOWED_SOURCES:
        return StructuredIntent(
            intent_type="ignored",
            confidence=0.0,
            source=source,
            parser="firewall",
            parameters={"reason": "Untrusted source cannot authorize commands."},
        )

    if context:
        context.refresh()

    raw = " ".join(text.split()).strip()
    if not raw:
        return StructuredIntent(intent_type="ignored", confidence=0.0, source=source)

    # Check wake-only utterances before stripping the wake prefix.
    wake_match = _WAKE_PREFIX.match(raw)
    if wake_match and not raw[wake_match.end():].strip(" .!?,:-"):
        speaker = "friday" if re.search(r"(?i)\b(?:friday|fri day|fryday)\b", wake_match[0]) else "jarvis"
        return StructuredIntent(
            intent_type="voice_control",
            action="wake",
            parameters={"speaker": speaker},
            confidence=0.96,
            source=source,
        )

    # Check wake-stripped text while preserving original punctuation/numbers for queries & math.
    clean = _strip_chrome(raw)
    norm = re.sub(r"[^a-z0-9]+", " ", clean.lower()).strip()
    if not norm:
        return StructuredIntent(intent_type="ignored", confidence=0.0, source=source)

    # Requirement 12: questions *about* commands never execute them.
    if _META_QUESTION.search(clean):
        return StructuredIntent(intent_type="question", confidence=0.95, parameters={"text": raw}, source=source)

    # Requirement 13: negation strictly blocks execution.
    if _NEGATION.search(_WAKE_PREFIX.sub("", raw).strip()):
        return StructuredIntent(
            intent_type="negated",
            confidence=0.95,
            parameters={"text": raw},
            source=source,
        )

    # Spoken approval / cancel for pending confirmation.
    if _APPROVAL.fullmatch(norm):
        return StructuredIntent(intent_type="approval", action="confirm", confidence=0.96, source=source)
    if _CANCEL.fullmatch(norm):
        return StructuredIntent(intent_type="cancel", action="cancel", confidence=0.96, source=source)

    # Short-term memory management commands.
    if re.fullmatch(r"forget (?:that|this|the last (?:thing|turn))", norm):
        return StructuredIntent(intent_type="memory_control", action="forget", confidence=0.96, source=source)
    if re.fullmatch(r"(?:clear|reset)(?: the)? (?:conversation|chat|context|memory)|start over|new topic", norm):
        return StructuredIntent(intent_type="memory_control", action="clear", confidence=0.96, source=source)
    if re.fullmatch(r"what were we talking about|what was our topic|recap", norm):
        return StructuredIntent(intent_type="memory_control", action="summary", confidence=0.95, source=source)
    if re.fullmatch(r"repeat(?: (?:your|the|that)(?: last)?(?: answer| response)?)?|say(?: that)? again|come again", norm):
        return StructuredIntent(intent_type="memory_control", action="repeat", confidence=0.95, source=source)

    # Replay last safe repeatable action ("Do it again").
    if re.fullmatch(r"do (?:it|that) again|repeat (?:that|the last action|the last command)", norm):
        last_action = context.memory.last_repeatable_action() if context else None
        if not last_action:
            return StructuredIntent(
                intent_type="clarify", confidence=0.75, requires_clarification=True,
                clarification="There is no recent safe action to repeat.", source=source,
            )
        if last_action.intent_type == "search" and last_action.application and last_action.query:
            return StructuredIntent(
                intent_type="search", application=last_action.application, action="search",
                parameters={"query": last_action.query, "replayed": "true"}, confidence=0.92, source=source,
            )
        if last_action.intent_type == "media_control" and last_action.action:
            return StructuredIntent(intent_type="media_control", action=last_action.action, confidence=0.92, source=source)
        if last_action.application and last_action.action:
            return StructuredIntent(
                intent_type="app_control", application=last_action.application, action=last_action.action,
                parameters={"replayed": "true"}, confidence=0.92, source=source,
            )

    # "Go back": return to previous confirmed app or exit Halo Desk.
    if re.fullmatch(r"go back|back to (?:the )?(?:previous|last) (?:one|app|window)", norm):
        if context:
            prev_app, _ = context.memory.resolve_app_reference("the previous one")
            if prev_app and len(context.memory.open_app_history) >= 2:
                return StructuredIntent(
                    intent_type="app_control", application=prev_app, action="focus",
                    confidence=0.90, source=source,
                )
            if context.memory.workspace_mode == "halo":
                return StructuredIntent(intent_type="camera_control", action="normal", confidence=0.90, source=source)
        return StructuredIntent(
            intent_type="clarify", confidence=0.70, requires_clarification=True,
            clarification="Which application would you like to go back to?", source=source,
        )

    # Educational / conversational follow-up questions using bounded local context.
    for followup_kind, pattern in _FOLLOWUP_PATTERNS:
        if pattern.fullmatch(clean):
            if context and (context.memory.previous_question or context.memory.previous_response):
                prompt = context.memory.build_local_prompt_context(clean)
                return StructuredIntent(
                    intent_type="question",
                    parameters={"followup": followup_kind, "text": raw, "prompt": prompt},
                    confidence=0.93,
                    source=source,
                )
            return StructuredIntent(
                intent_type="clarify", confidence=0.72, requires_clarification=True,
                clarification="What topic should I follow up on?", source=source,
            )

    # Cross-destination search follow-up: "Search the same thing on YouTube".
    same_search = _SEARCH_SAME.fullmatch(clean)
    if same_search:
        dest = "YouTube" if same_search[1].lower() == "youtube" else "Google"
        if context:
            _, topic = context.memory.resolve_last_search()
            if topic:
                return StructuredIntent(
                    intent_type="search", application=dest, action="search",
                    parameters={"query": topic, "from_context": "true"}, confidence=0.92, source=source,
                )
        return StructuredIntent(
            intent_type="clarify", application=dest, action="search", confidence=0.80,
            requires_clarification=True, clarification=f"What would you like me to search for on {dest}?", source=source,
        )

    # Requirement 11: natural corrections against short-lived context.
    corr_match = _CORRECTION_PREFIX.match(_WAKE_PREFIX.sub("", raw).strip().rstrip("?.!"))
    if corr_match:
        corrected = _handle_correction(corr_match[1], context, source)
        if corrected:
            return corrected
    short_corr = _CORRECTION_SHORT.match(_WAKE_PREFIX.sub("", raw).strip().rstrip("?.!"))
    if short_corr:
        corrected = _handle_correction(short_corr[1], context, source)
        if corrected:
            return corrected

    # OS shutdown guard (never confuse exiting JARVIS with shutting down Windows).
    if re.search(r"\b(?:shut down|power off|turn off|restart|reboot)(?: (?:the|my))? (?:windows|pc|computer|laptop|system|machine)\b", norm):
        return StructuredIntent(
            intent_type="clarify",
            confidence=0.96,
            requires_clarification=True,
            clarification="I cannot shut down or restart Windows. Say Jarvis switch off to exit JARVIS.",
            source=source,
        )

    # Refuse destructive verbs we do not support ("delete files", "erase disk", etc.),
    # while still allowing safe "remove full screen" / "exit full screen".
    if _DESTRUCTIVE_UNKNOWN.match(norm) and not re.fullmatch(r"remove(?: the)? full ?screen(?: mode)?", norm):
        return StructuredIntent(
            intent_type="clarify",
            confidence=0.90,
            requires_clarification=True,
            clarification="I cannot delete or remove files or apps. I can only open, close, or manage supported windows.",
            source=source,
        )

    # Exact media controls.
    if norm in MEDIA_ALIASES:
        return StructuredIntent(intent_type="media_control", action=norm, confidence=0.96, source=source)

    # Camera / Halo Desk commands.
    camera = _match_camera(norm)
    if camera:
        return camera.model_copy(update={"source": source})

    # Voice / system-lifecycle commands.
    voice = _match_voice(norm)
    if voice:
        return voice.model_copy(update={"source": source})

    # Authoritative clock, calendar, safe math, and live-info honesty guard.
    clock = clock_reply(norm)
    if clock is not None:
        return StructuredIntent(
            intent_type="system_info", action="clock", confidence=0.97,
            parameters={"answer": clock}, source=source,
        )
    math_ans = safe_math_reply(_WAKE_PREFIX.sub("", raw).strip())
    if math_ans is not None:
        return StructuredIntent(
            intent_type="system_info", action="math", confidence=0.97,
            parameters={"answer": math_ans}, source=source,
        )
    live_ans = unsupported_realtime_reply(norm)
    if live_ans is not None:
        return StructuredIntent(
            intent_type="system_info", action="unsupported_realtime", confidence=0.93,
            parameters={"answer": live_ans}, source=source,
        )

    # Check incomplete bare verbs: "Open", "Close", "Search", "Minimize".
    if norm in {"open", "launch", "start"}:
        return StructuredIntent(
            intent_type="clarify", action="open", confidence=0.85,
            requires_clarification=True,
            clarification="Which application would you like me to open?",
            source=source,
        )
    if norm in {"close", "quit", "exit"}:
        return StructuredIntent(
            intent_type="clarify", action="close", confidence=0.85,
            requires_clarification=True,
            clarification="Which window should I close?",
            source=source,
        )
    if norm in {"search", "google", "search google", "search youtube", "search on google", "search on youtube"}:
        dest = "YouTube" if "youtube" in norm else "Google"
        return StructuredIntent(
            intent_type="clarify", application=dest, action="search", confidence=0.90,
            requires_clarification=True,
            clarification=f"What would you like me to search for on {dest}?",
            source=source,
        )

    # Search intents (preserve exact original casing/symbols/numbers in query).
    yt = _SEARCH_YOUTUBE.match(clean)
    if yt and "youtube" in clean.lower():
        query = re.sub(r"(?i)\s+(?:on|in)\s+you ?tube$", "", yt[1]).strip(" ,:")
        if not query or query.lower() in {"for", "youtube", "on youtube"}:
            return StructuredIntent(
                intent_type="clarify", application="YouTube", action="search", confidence=0.90,
                requires_clarification=True, clarification="What would you like me to search for on YouTube?", source=source,
            )
        if PROTECTED.search(query):
            return StructuredIntent(
                intent_type="clarify", application="YouTube", action="search", confidence=0.95,
                requires_clarification=True, clarification="Remove private details before searching.", source=source,
            )
        return StructuredIntent(
            intent_type="search", application="YouTube", action="search",
            parameters={"query": query}, confidence=0.94, source=source,
        )

    trail_yt = _SEARCH_YOUTUBE_TRAILING.fullmatch(clean)
    if trail_yt and not re.match(r"(?i)^(?:open|close|minimi[sz]e|maximi[sz]e|restore|focus|switch|how|what|why|when|where|who|explain|tell|check|is|are|do|does|did|can|could)\b", clean):
        query = trail_yt[1].strip(" ,:")
        if query:
            if PROTECTED.search(query):
                return StructuredIntent(
                    intent_type="clarify", application="YouTube", action="search", confidence=0.95,
                    requires_clarification=True, clarification="Remove private details before searching.", source=source,
                )
            return StructuredIntent(
                intent_type="search", application="YouTube", action="search",
                parameters={"query": query}, confidence=0.92, source=source,
            )

    gg = _SEARCH_GOOGLE.match(clean)
    if gg:
        query = re.sub(r"(?i)\s+(?:on|in)\s+google$", "", gg[1]).strip(" ,:")
        if not query or query.lower() in {"for", "google", "on google"}:
            return StructuredIntent(
                intent_type="clarify", application="Google", action="search", confidence=0.90,
                requires_clarification=True, clarification="What would you like me to search for?", source=source,
            )
        if PROTECTED.search(query):
            return StructuredIntent(
                intent_type="clarify", application="Google", action="search", confidence=0.95,
                requires_clarification=True, clarification="That search looks sensitive. Remove private details before searching.", source=source,
            )
        return StructuredIntent(
            intent_type="search", application="Google", action="search",
            parameters={"query": query}, confidence=0.94, source=source,
        )

    trail_gg = _SEARCH_GOOGLE_TRAILING.fullmatch(clean)
    if trail_gg and not re.match(r"(?i)^(?:open|close|minimi[sz]e|maximi[sz]e|restore|focus|switch|how|what|why|when|where|who|explain|tell|check|is|are|do|does|did|can|could)\b", clean):
        query = trail_gg[1].strip(" ,:")
        if query:
            if PROTECTED.search(query):
                return StructuredIntent(
                    intent_type="clarify", application="Google", action="search", confidence=0.95,
                    requires_clarification=True, clarification="That search looks sensitive. Remove private details before searching.", source=source,
                )
            return StructuredIntent(
                intent_type="search", application="Google", action="search",
                parameters={"query": query}, confidence=0.92, source=source,
            )

    # Multi-app batch commands ("Open Calculator and Notepad", "Close Word and Excel").
    batch = re.fullmatch(r"(?i)(open|close|minimi[sz]e|maximi[sz]e|restore)\s+(.+)", clean)
    if batch and re.search(r"(?i)\s+and\s+|,\s*", batch[2]):
        verb = batch[1].lower().replace("ise", "ize")
        names = [n.strip() for n in re.split(r"(?i)\s+and\s+|,\s*", batch[2]) if n.strip()]
        if 1 < len(names) <= 4:
            targets = [_resolve_target(n) for n in names]
            if all(t and t.program != "picker" for t in targets):
                return StructuredIntent(
                    intent_type="batch_app_control",
                    action=verb,
                    parameters={"targets": ",".join(t.name for t in targets)},
                    confidence=0.93,
                    source=source,
                )
            if any(t is None for t in targets):
                return StructuredIntent(
                    intent_type="clarify",
                    action=verb,
                    confidence=0.65,
                    requires_clarification=True,
                    clarification=f"I didn't recognize one of those applications to {verb}. Please name supported apps.",
                    source=source,
                )

    # Single-app natural-language verbs (preserve ambiguity checks!).
    for action, pattern in (
        ("close", _CLOSE_PHRASE),
        ("minimize", _MINIMIZE_PHRASE),
        ("maximize", _MAXIMIZE_PHRASE),
        ("restore", _RESTORE_PHRASE),
        ("focus", _FOCUS_PHRASE),
        ("open", _OPEN_PHRASE),
    ):
        match = pattern.match(clean)
        if not match:
            continue
        obj = (match[1] or (match[2] if match.lastindex and match.lastindex >= 2 else "") or "").strip(" .!?,")
        # Requirement 9 & 10: resolve unambiguous context references or clarify safely.
        if _AMBIGUOUS_OBJECT.fullmatch(obj):
            if context and action in {"close", "minimize", "maximize", "restore", "focus"}:
                resolved, reason = context.memory.resolve_app_reference(obj)
                if resolved:
                    return StructuredIntent(
                        intent_type="app_control",
                        application=resolved,
                        action=action,
                        parameters={"resolved_from": obj},
                        confidence=0.90,
                        source=source,
                    )
                if reason:
                    return StructuredIntent(
                        intent_type="clarify", action=action, confidence=0.72,
                        requires_clarification=True, clarification=reason, source=source,
                    )
            if action == "close":
                msg = "Which window should I close?"
            elif action == "open":
                msg = "Which application would you like me to open?"
            else:
                msg = f"Which window should I {action}?"
            return StructuredIntent(
                intent_type="clarify", action=action, confidence=0.72,
                requires_clarification=True, clarification=msg, source=source,
            )
        target = _resolve_target(obj)
        if target:
            return StructuredIntent(
                intent_type="app_control",
                application=target.name,
                action=action,
                confidence=0.93,
                source=source,
            )
        # Check exact Phase 05 ambiguous nouns BEFORE fuzzy matching ("code" must not auto-pick VS Code).
        obj_norm = re.sub(r"^(?:the |my |a )", "", obj.lower()).strip()
        if obj_norm in {"code", "studio", "chat", "messages", "google apps", "browser app"}:
            return StructuredIntent(
                intent_type="clarify", action=action, confidence=0.70,
                requires_clarification=True,
                clarification="Which app? Try ChatGPT, VS Code, Gmail or WhatsApp.",
                source=source,
            )
        # Do not swallow ordinary questions/statements like "I want to learn physics" or "Start a timer".
        explicit_app_verb = not re.match(
            r"(?i)^(?:i (?:want|would like|need|wish) to|let me|let's|help me|use|check|get|run|start|show)\b",
            clean,
        )
        if action == "open" and not explicit_app_verb:
            return StructuredIntent(intent_type="question", confidence=0.80, parameters={"text": raw}, source=source)
        # Phonetic & fuzzy target recovery for accented/misheard explicit app commands.
        if explicit_app_verb:
            fuzzy_target, score, margin = _fuzzy_resolve_target(obj)
            if fuzzy_target and score >= 0.68:
                safe_auto = (
                    action not in DESTRUCTIVE_APP_ACTIONS
                    and (score >= 0.90 or (score >= 0.80 and margin >= 0.06))
                )
                if safe_auto:
                    return StructuredIntent(
                        intent_type="app_control",
                        application=fuzzy_target.name,
                        action=action,
                        parameters={"predicted_from": obj, "match_score": f"{score:.2f}"},
                        confidence=round(min(0.89, score), 2),
                        source=source,
                    )
                if score >= 0.72:
                    return StructuredIntent(
                        intent_type="clarify",
                        application=fuzzy_target.name,
                        action=action,
                        parameters={"predicted_from": obj, "match_score": f"{score:.2f}"},
                        confidence=round(score, 2),
                        requires_clarification=True,
                        clarification=f"Did you mean {action} {fuzzy_target.name}?",
                        source=source,
                    )
        parsed = parse_command(clean)
        if parsed and parsed.clarification:
            return StructuredIntent(
                intent_type="clarify", action=action, confidence=0.65,
                requires_clarification=True, clarification=parsed.clarification, source=source,
            )

    # Fallback: reuse exact DesktopActions.parse_command() for any remaining phrasing.
    parsed = parse_command(clean)
    if parsed and parsed.target and not parsed.query:
        return StructuredIntent(
            intent_type="app_control", application=parsed.target.name,
            action=parsed.verb, confidence=0.91, source=source,
        )
    if parsed and parsed.clarification:
        return StructuredIntent(
            intent_type="clarify", confidence=0.60,
            requires_clarification=True, clarification=parsed.clarification, source=source,
        )

    # Default: general conversational question routed to local Qwen3 (not an executable command).
    return StructuredIntent(intent_type="question", confidence=0.80, parameters={"text": raw}, source=source)


def validate_intent(intent: StructuredIntent) -> tuple[bool, str]:
    """Validate structured intents strictly before execution (defense in depth)."""
    if intent.source not in ALLOWED_SOURCES:
        return False, "Untrusted source cannot authorize commands."
    if intent.requires_clarification:
        return False, intent.clarification or "Could you clarify that request?"
    if intent.requires_confirmation:
        return False, intent.clarification or "Please confirm before I proceed."
    if intent.intent_type in {"app_control", "correction"} and intent.action in ALLOWED_APP_ACTIONS:
        if intent.application not in TARGET_NAMES:
            return False, "I don't recognize that application."
    elif intent.intent_type == "batch_app_control":
        if intent.action not in ALLOWED_APP_ACTIONS:
            return False, "Unsupported batch action."
        names = [n for n in intent.parameters.get("targets", "").split(",") if n]
        if not (1 < len(names) <= 4) or any(n not in TARGET_NAMES for n in names):
            return False, "Invalid batch destination list."
    elif intent.intent_type == "search":
        if intent.application not in {"Google", "YouTube"}:
            return False, "Unsupported search destination."
        query = intent.parameters.get("query", "").strip()
        if not query or PROTECTED.search(query):
            return False, "Search query is empty or contains private details."
    elif intent.intent_type == "camera_control":
        if intent.action not in ALLOWED_CAMERA_ACTIONS:
            return False, "Unsupported camera action."
    elif intent.intent_type == "voice_control":
        if intent.action not in ALLOWED_VOICE_ACTIONS:
            return False, "Unsupported voice action."
    elif intent.intent_type == "media_control":
        if intent.action not in MEDIA_ALIASES:
            return False, "Unsupported media control."
    return True, ""


def execute_intent(
    intent: StructuredIntent,
    desktop: DesktopActions,
    preview: bool = False,
    context: ConversationContext | None = None,
) -> dict:
    """Execute only validated user-authorized intents via existing DesktopActions."""
    if intent.intent_type == "ignored":
        return {"kind": "ignored", "message": ""}
    if intent.intent_type == "negated":
        return {"kind": "negated", "message": "Okay, I won't do that."}
    if intent.intent_type == "memory_control":
        if not context:
            return {"kind": "memory", "message": "Session memory is not active."}
        if intent.action == "forget":
            removed = context.memory.forget_last()
            return {"kind": "memory", "message": "Okay, I forgot that." if removed else "There is nothing recent to forget."}
        if intent.action == "clear":
            context.reset()
            return {"kind": "memory", "message": "Conversation cleared. Starting fresh."}
        if intent.action == "summary":
            return {"kind": "memory", "message": context.memory.summary()}
        if intent.action == "repeat":
            return {
                "kind": "memory",
                "message": context.memory.previous_response or "I don't have a previous answer to repeat.",
            }
    if intent.intent_type == "question":
        prompt = intent.parameters.get("prompt")
        return {"kind": "question", **({"contextPrompt": prompt} if prompt else {})}
    if intent.intent_type == "clarify":
        if context:
            context.memory.set_pending_clarification(intent.clarification, intent.action)
        return {"kind": "clarify", "message": intent.clarification or "Which application did you mean?"}
    if intent.intent_type == "system_info":
        answer = intent.parameters.get("answer", "")
        if context and answer:
            context.memory.record_turn("assistant", answer)
        return {"kind": "info", "message": answer}
    if intent.intent_type == "approval":
        if context and context.pending_confirmation:
            approved = context.pending_confirmation.model_copy(update={"requires_confirmation": False})
            context.pending_confirmation = None
            context.memory.pop_pending_approval()
            return execute_intent(approved, desktop, preview, context)
        return {"kind": "clarify", "message": "Nothing is waiting for confirmation."}
    if intent.intent_type == "cancel":
        if context:
            context.pending_confirmation = None
            context.memory.pop_pending_approval()
        return {"kind": "cancelled", "message": "Cancelled."}

    ok, reason = validate_intent(intent)
    if not ok:
        if intent.requires_confirmation and context:
            context.record(intent)
        return {"kind": "confirm" if intent.requires_confirmation else "clarify", "message": reason}

    def _outcome_status(result: dict) -> str:
        kind = result.get("kind", "")
        msg = result.get("message", "")
        if kind == "preview":
            return "preview"
        if kind == "cancelled":
            return "cancelled"
        if kind == "duplicate":
            return "attempted"
        if kind == "error" or kind == "clarify" or msg.startswith(("I could not", "Multiple windows", "Select the ")):
            return "failed"
        return "succeeded"

    if intent.intent_type in {"app_control", "correction"} and intent.application and intent.action in ALLOWED_APP_ACTIONS:
        result = desktop.run(f"{intent.action} {intent.application}", preview)
        if context:
            status = _outcome_status(result)
            context.memory.record_action(intent.intent_type, intent.application, intent.action, "", status, result.get("message", ""))
            if status in {"succeeded", "preview"}:
                context.record(intent)
        return result
    if intent.intent_type == "batch_app_control" and intent.action:
        names = [n for n in intent.parameters.get("targets", "").split(",") if n]
        result = desktop.run(f"{intent.action} {' and '.join(names)}", preview)
        if context:
            status = _outcome_status(result)
            for name in names:
                context.memory.record_action("app_control", name, intent.action, "", status, result.get("message", ""))
            if status in {"succeeded", "preview"}:
                context.record(intent)
        return result
    if intent.intent_type == "search" and intent.application:
        query = intent.parameters["query"]
        result = desktop.run(f"search {intent.application} for {query}", preview)
        if context:
            status = _outcome_status(result)
            context.memory.record_action("search", intent.application, "search", query, status, result.get("message", ""))
            if status in {"succeeded", "preview"}:
                context.record(intent)
        return result
    if intent.intent_type == "media_control" and intent.action:
        result = desktop.run(intent.action, preview)
        if context:
            status = _outcome_status(result)
            context.memory.record_action("media_control", None, intent.action, "", status, result.get("message", ""))
            if status in {"succeeded", "preview"}:
                context.record(intent)
        return result
    return {"kind": "question"}


_INTENT_PROMPT = (
    "You classify a user's desktop request into a JSON object matching the schema. "
    "Allowed intent_type: app_control, search, camera_control, voice_control, media_control, clarify, negated, question. "
    "Allowed application values: exact names from the provided list or null. "
    "Never invent commands, shell code, URLs, or unlisted apps. "
    "Questions about how to do something MUST be intent_type=question. "
    "Negated requests MUST be intent_type=negated."
)


async def recognize_intent_with_model(
    text: str,
    inference,
    source: SourceType = "user_voice",
) -> StructuredIntent:
    """Optional local Qwen3 fallback for complex intent interpretation with strict validation."""
    if source not in ALLOWED_SOURCES:
        return recognize_intent(text, source=source)
    if not inference or inference.model is None or inference.client is None:
        return StructuredIntent(intent_type="question", confidence=0.5, parameters={"text": text}, source=source)
    schema = {
        "type": "object",
        "properties": {
            "intent_type": {"type": "string", "enum": [
                "app_control", "search", "camera_control", "voice_control",
                "media_control", "clarify", "negated", "question",
            ]},
            "application": {"type": ["string", "null"]},
            "action": {"type": ["string", "null"]},
            "query": {"type": ["string", "null"]},
            "confidence": {"type": "number"},
            "requires_clarification": {"type": "boolean"},
            "clarification": {"type": "string"},
        },
        "required": ["intent_type", "application", "action", "query", "confidence", "requires_clarification", "clarification"],
        "additionalProperties": False,
    }
    apps_list = ", ".join(sorted(TARGET_NAMES))
    try:
        response = await inference.client.post("/api/chat", json={
            "model": "qwen3:4b",
            "stream": False,
            "think": False,
            "format": schema,
            "messages": [
                {"role": "system", "content": _INTENT_PROMPT + f" Applications: {apps_list}."},
                {"role": "user", "content": text},
            ],
            "options": {"temperature": 0.0, "num_predict": 160, "num_ctx": 2048},
            "keep_alive": "10m",
        }, timeout=15)
        raw = response.raise_for_status().json()["message"]["content"]
        import json
        data = json.loads(raw)
        params = {"query": data["query"]} if isinstance(data.get("query"), str) and data["query"].strip() else {}
        candidate = StructuredIntent(
            intent_type=data["intent_type"],
            application=data["application"],
            action=data["action"],
            parameters=params,
            confidence=max(0.0, min(1.0, float(data["confidence"]))),
            requires_clarification=bool(data["requires_clarification"]),
            clarification=str(data.get("clarification", ""))[:200],
            source=source,
            parser="local_model",
        )
        ok, reason = validate_intent(candidate)
        if not ok:
            return StructuredIntent(
                intent_type="clarify", confidence=0.0, requires_clarification=True,
                clarification=reason, source=source, parser="local_model",
            )
        return candidate
    except (OSError, ValueError, KeyError, TypeError, ValidationError):
        return StructuredIntent(intent_type="question", confidence=0.0, parameters={"text": text}, source=source)
