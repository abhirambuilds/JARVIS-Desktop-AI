"""Phase 06 centralized, immutable, single-use spoken action approval engine.

Designed as the reusable safety gate for Gmail/WhatsApp drafts, external AI
prompt sharing, file operations, and multi-window destructive actions.

Invariants:
  - In-memory only: never writes sensitive approval parameters to disk or logs.
  - Immutable pending records with canonical SHA-256 payload hash.
  - Single-use consumption: status transitions atomically before execution.
  - Rejects untrusted sources (model_output, document, webpage, assistant_speech, background_media).
  - Parameter corrections invalidate the previous ID and issue a new approval request.
"""

import hashlib
import json
import re
import threading
import time
from typing import Callable, Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field

RiskLevel = Literal["low", "review", "sensitive"]
ApprovalStatus = Literal["pending", "approved", "rejected", "expired", "invalidated", "consumed"]
ActionType = Literal[
    "ai_prompt",
    "email_draft",
    "whatsapp_draft",
    "batch_close",
    "quit_assistant",
    "private_action",
    "desktop_action",
]
DecisionSource = Literal[
    "user_voice",
    "user_text",
    "model_output",
    "document",
    "webpage",
    "assistant_speech",
    "background_media",
]

TRUSTED_SOURCES = frozenset({"user_voice", "user_text"})
DEFAULT_APPROVAL_TTL = 60.0

ACTION_RISK: dict[str, RiskLevel] = {
    "open_app": "low",
    "read_time": "low",
    "show_commands": "low",
    "switch_mode": "low",
    "ai_prompt": "review",
    "email_draft": "review",
    "whatsapp_draft": "review",
    "batch_close": "sensitive",
    "quit_assistant": "sensitive",
    "private_action": "sensitive",
    "desktop_action": "review",
}

_AFFIRMATIVE = re.compile(
    r"(?i)^(?:(?:uh|um|okay|ok|well) )?"
    r"(?:yes(?:,? (?:please(?: confirm)?|confirmed?|confirm(?: it)?|go ahead|do it|proceed))?|"
    r"yeah(?:,? confirm(?: it)?)?|yep(?:,? confirm(?: it)?)?|"
    r"sure(?:,? confirm(?: it)?)?|"
    r"okay confirm(?: it)?|ok confirm(?: it)?|"
    r"confirm(?: yes| it|ed)?|go ahead|proceed|do it|approved?)$"
)
_REJECTION = re.compile(
    r"(?i)^(?:no(?:,? (?:thanks|thank you))?|cancel(?: it)?|stop|don't do it|do not do it|never ?mind|abort|forget it|discard)$"
)
_CORRECTION = re.compile(
    r"(?i)^(?:(?:sorry|no|actually)[, ]+)?(?:change|update|replace) (?:the )?(recipient|subject|message|body|prompt|target) (?:to|with) (.+)$"
)
_REPLACE_ALT = re.compile(r"(?i)^no[, ]+i meant (.+)$")


def compute_payload_hash(action_type: str, target: str, parameters: dict[str, str]) -> str:
    canonical = json.dumps(
        {"action_type": action_type, "target": target, "parameters": parameters},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def risk_for_action(action_type: str, window_count: int = 1) -> RiskLevel:
    if action_type == "batch_close" and window_count > 1:
        return "sensitive"
    return ACTION_RISK.get(action_type, "review")


def requires_approval(risk: RiskLevel) -> bool:
    return risk in {"review", "sensitive"}


class PendingApproval(BaseModel):
    """Immutable, validated representation of an action awaiting spoken approval."""
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)

    id: str = Field(min_length=8, max_length=64)
    action_type: ActionType
    target: str = Field(min_length=1, max_length=120)
    risk: RiskLevel
    parameters: dict[str, str] = Field(default_factory=dict)
    payload_hash: str = Field(min_length=64, max_length=64)
    summary: str = Field(min_length=1, max_length=400)
    created_at: float
    expires_at: float
    status: ApprovalStatus = "pending"
    source: DecisionSource = "user_voice"


class ApprovalDecision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    outcome: Literal[
        "approved",
        "rejected",
        "ambiguous",
        "no_pending",
        "expired",
        "replayed",
        "untrusted_source",
        "corrected",
        "invalidated",
    ]
    message: str
    approval: PendingApproval | None = None
    authorized_action: PendingApproval | None = None


def classify_decision_phrase(text: str) -> tuple[str, str | None, str | None]:
    """Classify a spoken/typed reply into approve | reject | correct | ambiguous."""
    raw = " ".join(text.split()).strip()
    if not raw:
        return "ambiguous", None, None
    corr = _CORRECTION.fullmatch(raw)
    if corr:
        field = corr[1].lower()
        if field == "body":
            field = "message"
        return "correct", field, corr[2].strip()
    alt = _REPLACE_ALT.fullmatch(raw)
    if alt:
        return "correct", "content", alt[1].strip()
    clean = raw.rstrip(" .!?")
    if _AFFIRMATIVE.fullmatch(clean):
        return "approve", None, None
    if _REJECTION.fullmatch(clean):
        return "reject", None, None
    return "ambiguous", None, None


class ApprovalEngine:
    """Centralized, thread-safe, single-use approval gate."""

    def __init__(
        self,
        ttl_seconds: float = DEFAULT_APPROVAL_TTL,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._lock = threading.RLock()
        self._clock = clock
        self.ttl_seconds = ttl_seconds
        self._pending: PendingApproval | None = None
        self._seen_transcripts: dict[str, float] = {}
        self._consumed_ids: set[str] = set()

    def _build(
        self,
        action_type: ActionType,
        target: str,
        parameters: dict[str, str],
        summary: str,
        risk: RiskLevel | None = None,
        source: DecisionSource = "user_voice",
    ) -> PendingApproval:
        now = self._clock()
        clean_params = {str(k): str(v) for k, v in parameters.items()}
        return PendingApproval(
            id=uuid.uuid4().hex,
            action_type=action_type,
            target=target.strip(),
            risk=risk or risk_for_action(action_type),
            parameters=clean_params,
            payload_hash=compute_payload_hash(action_type, target.strip(), clean_params),
            summary=summary.strip()[:400],
            created_at=now,
            expires_at=now + self.ttl_seconds,
            status="pending",
            source=source,
        )

    def current(self) -> PendingApproval | None:
        with self._lock:
            if self._pending is None:
                return None
            if self._clock() >= self._pending.expires_at:
                self._pending = None
                return None
            return self._pending

    def request(
        self,
        action_type: ActionType,
        target: str,
        parameters: dict[str, str],
        summary: str,
        risk: RiskLevel | None = None,
        source: DecisionSource = "user_voice",
    ) -> PendingApproval:
        """Create a new immutable pending request, invalidating any prior pending one."""
        if source not in TRUSTED_SOURCES:
            raise ValueError("Untrusted sources cannot create approval requests.")
        with self._lock:
            # Nested requests cleanly invalidate the previous pending action (never stacked).
            approval = self._build(action_type, target, parameters, summary, risk=risk, source=source)
            self._pending = approval
            return approval

    def clear(self) -> None:
        with self._lock:
            self._pending = None

    def respond(
        self,
        text: str,
        source: DecisionSource = "user_voice",
        transcript_id: str | None = None,
        heard_at: float | None = None,
        expected_id: str | None = None,
    ) -> ApprovalDecision:
        """Evaluate an approval, rejection, or correction strictly once."""
        if source not in TRUSTED_SOURCES:
            return ApprovalDecision(
                outcome="untrusted_source",
                message="Untrusted input cannot approve or modify actions.",
                approval=self.current(),
            )
        with self._lock:
            pending = self._pending
            if pending is None:
                return ApprovalDecision(outcome="no_pending", message="Nothing is waiting for confirmation.")

            now = self._clock()
            if now >= pending.expires_at:
                expired = pending.model_copy(update={"status": "expired"})
                self._pending = None
                return ApprovalDecision(outcome="expired", message="That request expired. Please ask again.", approval=expired)

            if expected_id is not None and expected_id != pending.id:
                return ApprovalDecision(
                    outcome="invalidated",
                    message="That request was replaced or changed. Review the current request first.",
                    approval=pending,
                )

            if heard_at is not None and heard_at < pending.created_at:
                return ApprovalDecision(
                    outcome="replayed",
                    message="Ignored an older transcript from before this request.",
                    approval=pending,
                )

            if transcript_id is not None:
                while self._seen_transcripts:
                    earliest = next(iter(self._seen_transcripts))
                    if self._seen_transcripts[earliest] > now:
                        break
                    del self._seen_transcripts[earliest]
                if transcript_id in self._seen_transcripts:
                    return ApprovalDecision(
                        outcome="replayed",
                        message="Ignored duplicate recognition result.",
                        approval=pending,
                    )
                if len(self._seen_transcripts) >= 4096:
                    return ApprovalDecision(
                        outcome="ambiguous",
                        message="Too many recognition results. Wait briefly or use the confirmation button.",
                        approval=pending,
                    )
                self._seen_transcripts[transcript_id] = now + self.ttl_seconds

            # Verify payload integrity before honoring any approval.
            recomputed = compute_payload_hash(pending.action_type, pending.target, pending.parameters)
            if recomputed != pending.payload_hash or pending.id in self._consumed_ids:
                invalid = pending.model_copy(update={"status": "invalidated"})
                self._pending = None
                return ApprovalDecision(
                    outcome="invalidated",
                    message="Request changed or was already processed. Please start again.",
                    approval=invalid,
                )

            kind, field, value = classify_decision_phrase(text)
            if kind == "reject":
                rejected = pending.model_copy(update={"status": "rejected"})
                self._pending = None
                return ApprovalDecision(outcome="rejected", message="Cancelled.", approval=rejected)

            if kind == "correct" and field and value:
                updated_params = dict(pending.parameters)
                if field == "content":
                    target_key = "prompt" if "prompt" in updated_params else "message" if "message" in updated_params else "content"
                    updated_params[target_key] = value
                else:
                    updated_params[field] = value
                summary_parts = [f"{pending.target}"] + [f"{k}: {v}" for k, v in updated_params.items() if v]
                replacement = self._build(
                    pending.action_type,
                    pending.target,
                    updated_params,
                    " · ".join(summary_parts),
                    risk=pending.risk,
                    source=source,
                )
                self._pending = replacement
                return ApprovalDecision(
                    outcome="corrected",
                    message=f"Updated. {replacement.summary}. Say yes, confirm or cancel.",
                    approval=replacement,
                )

            if kind == "approve":
                # Atomically mark consumed BEFORE returning authorized_action (exactly once).
                consumed = pending.model_copy(update={"status": "consumed"})
                self._consumed_ids.add(pending.id)
                self._pending = None
                return ApprovalDecision(
                    outcome="approved",
                    message=f"Confirmed {pending.target}.",
                    approval=consumed,
                    authorized_action=consumed,
                )

            return ApprovalDecision(
                outcome="ambiguous",
                message="Please say yes confirm to proceed, or cancel to discard.",
                approval=pending,
            )
