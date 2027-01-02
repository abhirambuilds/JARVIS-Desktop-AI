"""Prompts 281–290 — Collaborative computer use (`Explain / Guide / Act`), safe planning & recovery."""
from __future__ import annotations

from dataclasses import dataclass, field
import re
from typing import Callable, Literal

from screen_privacy import screen_text_has_instruction_injection

CopilotMode = Literal["explain", "guide", "act"]
ALLOWED_TOOLS = frozenset({"focus_window", "click_control", "type_text", "scroll", "select_item"})
BLOCKING_DIALOG_RE = re.compile(
    r"(?i)(?:captcha|verify you are human|enter password|sign in|payment|checkout|credit card|save changes|unsaved|permission required|uac)"
)


@dataclass(frozen=True)
class PlannedStep:
    id: str
    tool: str
    target_id: str
    label: str
    risk: Literal["low", "review", "blocked"]
    postcondition: str
    irreversible: bool = False


class CopilotRuntime:
    """Enforces Explain/Guide read-only guarantee, manual yield, blocking dialogs & revisioned cancellation."""

    def __init__(self, dispatcher: Callable[[PlannedStep], bool] | None = None) -> None:
        self.mode: CopilotMode = "explain"
        self.revision = 0
        self.active_goal = ""
        self.manual_yielded = False
        self.dispatcher = dispatcher
        self.dispatch_log: list[str] = []
        self.speculative_cancelled: list[str] = []

    def set_mode(self, mode: CopilotMode) -> None:
        self.mode = mode

    def validate_plan(self, steps: list[PlannedStep]) -> tuple[bool, str]:
        if len(steps) > 12:
            return False, "unbounded-plan-rejected"
        for s in steps:
            if s.tool not in ALLOWED_TOOLS:
                return False, f"unknown-tool:{s.tool}"
            if re.search(r"[;&|`$]|\b(?:powershell|cmd|rm|del|curl)\b", s.label, re.I):
                return False, "shell-like-label-rejected"
        return True, "ok"

    def detect_blocker(self, visible_text: str) -> str | None:
        m = BLOCKING_DIALOG_RE.search(visible_text or "")
        return m.group(0) if m else None

    def change_direction(self, new_goal: str) -> int:
        self.revision += 1
        self.speculative_cancelled.append(f"rev-{self.revision - 1}")
        self.active_goal = new_goal
        return self.revision

    def on_manual_user_input(self) -> None:
        self.manual_yielded = True

    def execute_step(
        self,
        step: PlannedStep,
        *,
        plan_revision: int,
        visible_text: str = "",
        control_enabled: bool = True,
        duplicate_count: int = 1,
        source: Literal["user", "screen_ocr", "model"] = "user",
        postcondition_check: Callable[[], bool] | None = None,
    ) -> dict:
        # Prompt 290 — Screen text and model output can NEVER authorize an action!
        if source != "user" or screen_text_has_instruction_injection(step.label):
            return {"status": "blocked", "reason": "untrusted-source"}
        # Prompt 281 — Explain & Guide modes are mechanically forbidden from dispatching clicks/keys!
        if self.mode in {"explain", "guide"}:
            return {"status": "guide-only", "reason": f"mode:{self.mode}", "highlight": step.target_id}
        # Prompt 284 — Stale revision callbacks must never execute!
        if plan_revision != self.revision:
            return {"status": "cancelled", "reason": "stale-revision"}
        # Prompt 288 — Physical user input yields immediately!
        if self.manual_yielded:
            return {"status": "paused", "reason": "manual-user-precedence"}
        # Prompt 289 — Never bypass CAPTCHAs, passwords, payment or unsaved prompts!
        blocker = self.detect_blocker(visible_text)
        if blocker:
            return {"status": "blocked", "reason": f"blocking-dialog:{blocker}"}
        # Prompt 286 — Ambiguous or disabled targets highlight instead of clicking!
        if not control_enabled:
            return {"status": "clarify", "reason": "control-disabled", "highlight": step.target_id}
        if duplicate_count > 1:
            return {"status": "clarify", "reason": "ambiguous-duplicate-controls", "highlight": step.target_id}
        if step.tool not in ALLOWED_TOOLS:
            return {"status": "blocked", "reason": "unknown-tool"}

        ok_dispatch = bool(self.dispatcher(step)) if self.dispatcher else False
        if not ok_dispatch:
            return {"status": "failed", "reason": "dispatch-returned-false", "retryAllowed": not step.irreversible}
        self.dispatch_log.append(step.id)

        # Prompt 287 — Verify postcondition before reporting completed!
        if postcondition_check is not None:
            observed = bool(postcondition_check())
            if not observed:
                return {"status": "unknown", "reason": "postcondition-unverified", "retryAllowed": not step.irreversible}
        return {"status": "completed", "reason": "observed-postcondition"}
