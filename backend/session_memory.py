"""Phase 06 in-memory short-term conversational session memory.

Privacy & safety invariants:
  - Strictly in-memory (never persists personal conversations to disk).
  - Never shared with cloud/Groq requests (local Qwen3 follow-ups only).
  - Thread-safe via RLock against overlapping/interrupted requests.
  - Strictly separates attempted actions from verified succeeded/preview actions.
  - Enforces independent TTLs for general context and pending approvals.
"""

from collections import deque
from dataclasses import dataclass
import threading
import time
from typing import Callable, Literal

DEFAULT_TTL_SECONDS = 180.0
APPROVAL_TTL_SECONDS = 60.0
MAX_TURNS = 8
MAX_ACTIONS = 8
MAX_OPEN_APPS = 6
MAX_CONTEXT_CHARS = 900

ActionStatus = Literal["attempted", "succeeded", "preview", "failed", "cancelled"]
WorkspaceMode = Literal["normal", "halo", "standby"]
Speaker = Literal["jarvis", "friday"]

_LIVE_APP_VERBS = frozenset({"open", "focus", "restore", "maximize", "minimize"})


@dataclass(frozen=True)
class ActionRecord:
    intent_type: str
    application: str | None
    action: str | None
    query: str
    status: ActionStatus
    message: str
    timestamp: float


@dataclass(frozen=True)
class ConversationTurn:
    role: Literal["user", "assistant"]
    text: str
    speaker: Speaker
    timestamp: float


class SessionMemory:
    """Bounded, expiring, thread-safe short-term session state."""

    def __init__(
        self,
        ttl_seconds: float = DEFAULT_TTL_SECONDS,
        approval_ttl_seconds: float = APPROVAL_TTL_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._lock = threading.RLock()
        self._clock = clock
        self.ttl_seconds = ttl_seconds
        self.approval_ttl_seconds = approval_ttl_seconds

        self.turns: deque[ConversationTurn] = deque(maxlen=MAX_TURNS)
        self.recent_actions: deque[ActionRecord] = deque(maxlen=MAX_ACTIONS)
        self.open_app_history: list[str] = []
        self.last_confirmed_app: str | None = None
        self.last_requested_app: str | None = None
        self.last_search_topic: str | None = None
        self.last_search_destination: str | None = None
        self.previous_question: str | None = None
        self.previous_response: str | None = None
        self.pending_clarification: dict | None = None
        self.pending_approval: dict | None = None
        self.pending_approval_at: float = 0.0
        self.speaker: Speaker = "jarvis"
        self.workspace_mode: WorkspaceMode = "normal"
        self.updated_at: float = 0.0

    def _now(self) -> float:
        return self._clock()

    def _touch(self) -> None:
        self.updated_at = self._now()

    def expire(self) -> None:
        with self._lock:
            now = self._now()
            if self.pending_approval is not None and (now - self.pending_approval_at) > self.approval_ttl_seconds:
                self.pending_approval = None
                self.pending_approval_at = 0.0
            if self.updated_at > 0 and (now - self.updated_at) > self.ttl_seconds:
                self.clear(preserve_identity=True)

    def clear(self, preserve_identity: bool = True) -> None:
        with self._lock:
            self.turns.clear()
            self.recent_actions.clear()
            self.open_app_history.clear()
            self.last_confirmed_app = None
            self.last_requested_app = None
            self.last_search_topic = None
            self.last_search_destination = None
            self.previous_question = None
            self.previous_response = None
            self.pending_clarification = None
            self.pending_approval = None
            self.pending_approval_at = 0.0
            self.updated_at = 0.0
            if not preserve_identity:
                self.speaker = "jarvis"
                self.workspace_mode = "normal"

    def forget_last(self) -> bool:
        with self._lock:
            self.expire()
            removed = False
            if self.turns:
                last_role = self.turns[-1].role
                self.turns.pop()
                removed = True
                if last_role == "assistant" and self.turns and self.turns[-1].role == "user":
                    self.turns.pop()
                self.previous_question = next((t.text for t in reversed(self.turns) if t.role == "user"), None)
                self.previous_response = next((t.text for t in reversed(self.turns) if t.role == "assistant"), None)
            if self.recent_actions:
                last_act = self.recent_actions.pop()
                removed = True
                if last_act.application and self.open_app_history and self.open_app_history[-1] == last_act.application:
                    self.open_app_history.pop()
                self.last_confirmed_app = self.open_app_history[-1] if self.open_app_history else None
                self.last_requested_app = self.recent_actions[-1].application if self.recent_actions else None
                if last_act.intent_type == "search":
                    prior_search = next(
                        (a for a in reversed(self.recent_actions) if a.intent_type == "search" and a.query),
                        None,
                    )
                    self.last_search_topic = prior_search.query if prior_search else None
                    self.last_search_destination = prior_search.application if prior_search else None
            if removed:
                self._touch()
            return removed

    def set_speaker(self, speaker: Speaker) -> None:
        with self._lock:
            if speaker != self.speaker:
                # Never carry a pending approval across an agent switch.
                self.pending_approval = None
                self.pending_approval_at = 0.0
                self.speaker = speaker

    def set_workspace_mode(self, mode: WorkspaceMode) -> None:
        with self._lock:
            self.workspace_mode = mode

    def set_pending_approval(self, payload: dict) -> None:
        with self._lock:
            self.pending_approval = dict(payload)
            self.pending_approval_at = self._now()
            self._touch()

    def pop_pending_approval(self) -> dict | None:
        with self._lock:
            self.expire()
            item = self.pending_approval
            self.pending_approval = None
            self.pending_approval_at = 0.0
            return item

    def set_pending_clarification(self, message: str, action: str | None = None) -> None:
        with self._lock:
            self.pending_clarification = {"message": message, "action": action, "at": self._now()}
            self._touch()

    def clear_pending_clarification(self) -> None:
        with self._lock:
            self.pending_clarification = None

    def record_turn(self, role: Literal["user", "assistant"], text: str, speaker: Speaker | None = None) -> None:
        cleaned = " ".join(text.split()).strip()
        if not cleaned:
            return
        with self._lock:
            self.expire()
            active = speaker or self.speaker
            self.turns.append(ConversationTurn(role=role, text=cleaned[:600], speaker=active, timestamp=self._now()))
            if role == "user":
                self.previous_question = cleaned[:600]
            else:
                self.previous_response = cleaned[:600]
            self._touch()

    def record_qa(self, question: str, answer: str, speaker: Speaker | None = None) -> None:
        with self._lock:
            self.record_turn("user", question, speaker)
            self.record_turn("assistant", answer, speaker)

    def record_action(
        self,
        intent_type: str,
        application: str | None,
        action: str | None,
        query: str = "",
        status: ActionStatus = "attempted",
        message: str = "",
    ) -> None:
        with self._lock:
            self.expire()
            record = ActionRecord(
                intent_type=intent_type,
                application=application,
                action=action,
                query=query,
                status=status,
                message=message[:240],
                timestamp=self._now(),
            )
            self.recent_actions.append(record)
            if application and intent_type in {"app_control", "correction"}:
                self.last_requested_app = application
            # Only verified success or explicit preview updates confirmed app state.
            if status in {"succeeded", "preview"}:
                if intent_type in {"app_control", "correction"} and application:
                    if action == "close":
                        self.open_app_history = [app for app in self.open_app_history if app != application]
                        self.last_confirmed_app = self.open_app_history[-1] if self.open_app_history else None
                    elif action in _LIVE_APP_VERBS:
                        self.last_confirmed_app = application
                        if application in self.open_app_history:
                            self.open_app_history.remove(application)
                        self.open_app_history.append(application)
                        if len(self.open_app_history) > MAX_OPEN_APPS:
                            self.open_app_history = self.open_app_history[-MAX_OPEN_APPS:]
                elif intent_type == "search" and query:
                    self.last_search_topic = query
                    self.last_search_destination = application or "Google"
                self.pending_clarification = None
            elif status == "failed" and intent_type in {"app_control", "correction"} and application:
                # Failed launch must not pretend the app is open/confirmed.
                if self.last_confirmed_app == application and application not in self.open_app_history:
                    self.last_confirmed_app = None
            self._touch()

    def resolve_app_reference(self, ref: str) -> tuple[str | None, str]:
        """Resolve pronouns/ordinals safely. Returns (app_name, clarification_if_ambiguous)."""
        with self._lock:
            self.expire()
            key = " ".join(ref.lower().split()).strip(" .!?,")
            if key in {"it", "that", "this", "that one", "this one", "the app", "the window", "the application", "the program"}:
                # If the most recent request failed and differs from last confirmed app, ask instead of guessing.
                if self.last_requested_app and self.last_requested_app != self.last_confirmed_app:
                    if self.recent_actions and self.recent_actions[-1].status == "failed":
                        return None, "The previous application action failed. Which application did you mean?"
                if self.last_confirmed_app:
                    return self.last_confirmed_app, ""
                return None, "Which application do you mean?"
            if key in {"the first one", "first one", "the first app", "first app"}:
                if len(self.open_app_history) >= 2:
                    return self.open_app_history[0], ""
                return None, "I am not sure which app was opened first. Please name it."
            if key in {"the previous one", "previous one", "the last one", "last one", "the other one", "other one"}:
                if len(self.open_app_history) >= 2:
                    return self.open_app_history[-2], ""
                if self.last_confirmed_app:
                    return self.last_confirmed_app, ""
                return None, "Which previous application do you mean?"
            return None, ""

    def resolve_last_search(self) -> tuple[str | None, str | None]:
        with self._lock:
            self.expire()
            return self.last_search_destination, self.last_search_topic

    def last_repeatable_action(self) -> ActionRecord | None:
        with self._lock:
            self.expire()
            for record in reversed(self.recent_actions):
                if record.status not in {"succeeded", "preview"}:
                    continue
                if record.intent_type == "app_control" and record.action in _LIVE_APP_VERBS:
                    return record
                if record.intent_type in {"search", "media_control"}:
                    return record
            return None

    def summary(self) -> str:
        with self._lock:
            self.expire()
            parts: list[str] = []
            if self.previous_question:
                parts.append(f'We were discussing "{self.previous_question}".')
            if self.last_search_topic:
                parts.append(f'Your last search was "{self.last_search_topic}" on {self.last_search_destination or "Google"}.')
            if self.last_confirmed_app:
                parts.append(f"The last active app was {self.last_confirmed_app}.")
            if not parts:
                return "We haven't started a conversation topic yet."
            return " ".join(parts)

    def build_local_prompt_context(self, followup_instruction: str) -> str:
        """Build a compact local-only prompt for Qwen3 follow-ups (never sent to cloud)."""
        with self._lock:
            self.expire()
            snippets: list[str] = []
            if self.previous_question:
                snippets.append(f"Previous question: {self.previous_question}")
            if self.previous_response:
                snippets.append(f"Previous answer: {self.previous_response}")
            if self.last_search_topic:
                snippets.append(f"Recent search topic: {self.last_search_topic}")
            context_block = "\n".join(snippets)
            if len(context_block) > MAX_CONTEXT_CHARS:
                context_block = context_block[:MAX_CONTEXT_CHARS].rsplit(" ", 1)[0] + "..."
            if not context_block:
                return followup_instruction
            return f"{context_block}\n\nFollow-up request: {followup_instruction}"

    def snapshot(self) -> dict:
        with self._lock:
            self.expire()
            return {
                "speaker": self.speaker,
                "workspaceMode": self.workspace_mode,
                "turnCount": len(self.turns),
                "actionCount": len(self.recent_actions),
                "lastConfirmedApp": self.last_confirmed_app,
                "lastRequestedApp": self.last_requested_app,
                "openAppHistory": list(self.open_app_history),
                "lastSearchTopic": self.last_search_topic,
                "lastSearchDestination": self.last_search_destination,
                "hasPendingApproval": self.pending_approval is not None,
                "hasPreviousAnswer": self.previous_response is not None,
            }
