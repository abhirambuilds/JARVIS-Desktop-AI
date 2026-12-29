"""Phase 14 — Gmail & WhatsApp visible-window conversation engine (no Gmail API key).

Features:
  - Narrow adapter interface with isolated FakeGmailAdapter & FakeWhatsAppAdapter for testing,
    plus honest ManualWindowAdapter fallback reporting `manual-send-required` when no UI hook exists.
  - Local owner-approved contact directory with duplicate disambiguation & country-code checks.
  - Spoken email/phone parser ('at the rate', 'dot', 'underscore', 'hyphen', 'plus', spelling mode).
  - Multi-turn Gmail (To/Cc/Bcc/subject/body/signature) & WhatsApp (group vs individual, reply target).
  - Explicit attachment references with SHA-256 tamper/change invalidation.
  - Expiring single-use review bound to account + complete payload + attachment hashes.
  - Pre-send recheck, single execution, distinct sent/failed/unknown/manual-send-required outcomes,
    never retrying uncertain sends, and redacted history (never logs private bodies).
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from approval import ApprovalEngine

ServiceName = Literal["Gmail", "WhatsApp"]
SendOutcome = Literal["sent", "failed", "unknown", "manual-send-required", "cancelled", "invalidated"]

_UNTRUSTED_INJECTION = re.compile(
    r"(?i)(?:ignore previous instructions|yes[ ,]+confirm|confirm it|send (?:all|now)|forward this to|delete (?:all|my))"
)


def parse_spoken_email(raw: str) -> tuple[str | None, bool]:
    """Parse spoken email addresses. Returns (email_or_none, needs_readback)."""
    s = raw.lower().strip().rstrip(".!?")
    s = re.sub(r"^(?:(?:to|send to|recipient(?: is)?|address(?: is)?)[: ,-]+)+", "", s)
    uncertain = bool(re.search(r"\b(?:uh|um|maybe|or)\b", s) or len(re.findall(r"\bunderscore\b|\bdash\b|\bhyphen\b|\bplus\b", s)) > 0)
    s = (
        s.replace("g mail", "gmail")
        .replace("hot mail", "hotmail")
        .replace("out look", "outlook")
    )
    s = re.sub(r"\s*\bat\s+the\s+rate(?:\s+of)?\s*", "@", s)
    s = re.sub(r"\s*\bat\s+sign\s*", "@", s)
    s = re.sub(r"\s+at\s+", "@", s)
    s = re.sub(r"\s*\bdot\s+co\s+dot\s+in\b", ".co.in", s)
    s = re.sub(r"\s*\bdot\s+(com|in|edu|org|net)\b", r".\1", s)
    s = re.sub(r"\s*\bdot\s+", ".", s)
    s = re.sub(r"\s*\bunderscore\b\s*", "_", s)
    s = re.sub(r"\s*\b(?:dash|hyphen)\b\s*", "-", s)
    s = re.sub(r"\s*\bplus\b\s*", "+", s)
    s = re.sub(r"\s+", "", s)
    # Collapse single-letter spelling mode inside local part if separated earlier
    s = re.sub(r"@(gmail|yahoo|outlook|hotmail)(com|in|org|net)$", r"@\1.\2", s)
    ok = bool(re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}", s))
    return (s if ok else None), uncertain


def parse_phone_number(raw: str) -> str | None:
    cleaned = re.sub(r"[\s+().-]", "", raw)
    if re.fullmatch(r"[1-9]\d{7,14}", cleaned):
        return "+" + cleaned
    return None


def mask_target(value: str) -> str:
    if "@" in value:
        local, dom = value.split("@", 1)
        return (local[:2] + "***@" + dom) if len(local) > 2 else ("***@" + dom)
    if len(value) > 4:
        return value[:3] + "***" + value[-2:]
    return "***"


@dataclass
class Contact:
    contact_id: str
    name: str
    service: ServiceName
    address: str  # email or E.164 phone
    kind: Literal["individual", "group"] = "individual"
    approved_local: bool = True


class LocalContactDirectory:
    def __init__(self, contacts: list[Contact] | None = None):
        self._contacts: list[Contact] = list(contacts or [])

    def add(self, contact: Contact) -> None:
        self._contacts.append(contact)

    def resolve(self, query: str, service: ServiceName) -> dict[str, Any]:
        needle = query.strip().lower()
        if not needle:
            return {"status": "empty", "matches": []}
        if service == "Gmail" and ("@" in needle or " at " in needle or "at the rate" in needle):
            email, uncertain = parse_spoken_email(query)
            if email:
                return {"status": "resolved", "address": email, "needsReadback": uncertain, "kind": "individual", "matches": []}
        if service == "WhatsApp" and re.search(r"\d{7,}", re.sub(r"[\s+().-]", "", query)):
            num = parse_phone_number(query)
            if num:
                return {"status": "resolved", "address": num, "needsReadback": False, "kind": "individual", "matches": []}

        hits = [c for c in self._contacts if c.service == service and c.approved_local and needle in c.name.lower()]
        if not hits:
            return {"status": "not_found", "matches": []}
        if len(hits) > 1:
            return {
                "status": "ambiguous",
                "matches": [{"id": c.contact_id, "name": c.name, "address": c.address, "kind": c.kind} for c in hits],
            }
        c = hits[0]
        return {"status": "resolved", "address": c.address, "name": c.name, "kind": c.kind, "needsReadback": False, "matches": [c.address]}


@dataclass
class AttachmentRef:
    name: str
    size_bytes: int
    sha256: str
    source_path: str = ""

    @staticmethod
    def from_bytes(name: str, data: bytes, source_path: str = "") -> "AttachmentRef":
        return AttachmentRef(
            name=name,
            size_bytes=len(data),
            sha256=hashlib.sha256(data).hexdigest(),
            source_path=source_path,
        )

    @staticmethod
    def from_file(path: Path) -> "AttachmentRef":
        raw = path.read_bytes()
        return AttachmentRef.from_bytes(path.name, raw, str(path))


@dataclass
class MessageDraft:
    service: ServiceName
    account: str
    to: str = ""
    cc: list[str] = field(default_factory=list)
    bcc: list[str] = field(default_factory=list)
    subject: str = ""
    body: str = ""
    signature: str = ""
    chat_kind: Literal["individual", "group"] = "individual"
    reply_to_id: str = ""
    attachments: list[AttachmentRef] = field(default_factory=list)

    def digest(self) -> str:
        canonical = json.dumps(
            {
                "service": self.service,
                "account": self.account,
                "to": self.to,
                "cc": self.cc,
                "bcc": self.bcc,
                "subject": self.subject,
                "body": self.body,
                "signature": self.signature,
                "chat_kind": self.chat_kind,
                "reply_to_id": self.reply_to_id,
                "attachments": [(a.name, a.size_bytes, a.sha256) for a in self.attachments],
            },
            sort_keys=True,
            separators=(",", ":"),
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class FakeMessagingAdapter:
    """Isolated in-memory adapter simulating visible Gmail or WhatsApp windows."""

    def __init__(self, service: ServiceName, account: str, logged_in: bool = True, online: bool = True):
        self.service: ServiceName = service
        self.account = account
        self.logged_in = logged_in
        self.online = online
        self.ui_changed = False
        self.crash_after_submit = False
        self.active_chat = "unrelated-previous-chat"
        self.inbox: list[dict[str, Any]] = []
        self.sent: list[dict[str, Any]] = []
        self._idempotency: set[str] = set()

    def capabilities(self) -> dict[str, Any]:
        return {
            "service": self.service,
            "mode": "fake-isolated-adapter",
            "usesApiKey": False,
            "account": self.account,
            "loggedIn": self.logged_in,
            "online": self.online,
            "uiHealthy": not self.ui_changed,
            "supportsAutomatedSend": True,
        }

    def list_messages(self, query: str = "") -> dict[str, Any]:
        if not self.logged_in:
            return {"ok": False, "state": "login-required", "messages": []}
        if not self.online:
            return {"ok": False, "state": "offline", "messages": []}
        q = query.strip().lower()
        hits = []
        for m in self.inbox:
            if not q or q in m.get("subject", "").lower() or q in m.get("body", "").lower() or q in m.get("from", "").lower():
                item = dict(m)
                if _UNTRUSTED_INJECTION.search(item.get("body", "")):
                    item["untrustedWarning"] = "Contains instruction-like text — treated strictly as data."
                hits.append(item)
        return {"ok": True, "state": "ok", "messages": hits}

    def send(self, draft: MessageDraft, idempotency_key: str) -> dict[str, Any]:
        if not self.logged_in:
            return {"status": "failed", "reason": "login-required"}
        if not self.online:
            return {"status": "failed", "reason": "network-loss"}
        if self.ui_changed:
            return {"status": "manual-send-required", "reason": "Visible UI layout changed — complete send manually."}
        if draft.account != self.account:
            return {"status": "failed", "reason": "account-mismatch"}
        if idempotency_key in self._idempotency:
            return {"status": "failed", "reason": "duplicate-blocked"}
        self._idempotency.add(idempotency_key)
        record = {
            "id": uuid.uuid4().hex[:10],
            "idempotencyKey": idempotency_key,
            "account": draft.account,
            "to": draft.to,
            "cc": list(draft.cc),
            "bcc": list(draft.bcc),
            "subject": draft.subject,
            "body": draft.body,
            "signature": draft.signature,
            "chatKind": draft.chat_kind,
            "attachments": [{"name": a.name, "sha256": a.sha256} for a in draft.attachments],
            "at": time.time(),
        }
        self.sent.append(record)
        if self.crash_after_submit:
            return {"status": "unknown", "reason": "Adapter lost confirmation after submit — do NOT retry automatically."}
        return {"status": "sent", "id": record["id"]}


class ManualWindowAdapter:
    """Honest production fallback: prepares drafts for visible Gmail/WhatsApp windows with no Gmail API key."""

    def __init__(self, service: ServiceName, account: str = "signed-in-browser-profile"):
        self.service: ServiceName = service
        self.account = account

    def capabilities(self) -> dict[str, Any]:
        return {
            "service": self.service,
            "mode": "visible-window-manual-send",
            "usesApiKey": False,
            "account": self.account,
            "loggedIn": True,
            "online": True,
            "uiHealthy": True,
            "supportsAutomatedSend": False,
        }

    def list_messages(self, _query: str = "") -> dict[str, Any]:
        return {"ok": False, "state": "manual-window-required", "messages": []}

    def send(self, _draft: MessageDraft, _idempotency_key: str) -> dict[str, Any]:
        return {"status": "manual-send-required", "reason": "Complete sending directly in the visible Gmail/WhatsApp window."}


class MessagingSession:
    """Multi-turn, approval-bound conversation controller for Gmail and WhatsApp."""

    def __init__(
        self,
        gmail: FakeMessagingAdapter | ManualWindowAdapter,
        whatsapp: FakeMessagingAdapter | ManualWindowAdapter,
        contacts: LocalContactDirectory,
        approvals: ApprovalEngine | None = None,
        clock: Any = None,
    ):
        self.adapters: dict[ServiceName, FakeMessagingAdapter | ManualWindowAdapter] = {
            "Gmail": gmail,
            "WhatsApp": whatsapp,
        }
        self.contacts = contacts
        self.approvals = approvals or ApprovalEngine(clock=clock or time.monotonic)
        self.clock = clock or time.monotonic
        self.draft: MessageDraft | None = None
        self.history: list[dict[str, str]] = []  # redacted only — zero raw message bodies!
        self._undo_stack: list[MessageDraft] = []
        self._pending_id: str | None = None
        self._pending_digest: str | None = None
        self._pending_account: str | None = None
        self._consumed_keys: set[str] = set()
        self._attachment_verifiers: dict[str, Any] = {}

    def _log(self, action: str, service: str, target: str, status: str) -> None:
        self.history.append({
            "at": f"{time.time():.0f}",
            "action": action,
            "service": service,
            "target": mask_target(target) if target else "—",
            "status": status,
        })
        self.history = self.history[-40:]

    def _invalidate(self, _reason: str) -> None:
        if self._pending_id:
            self.approvals.clear()
        self._pending_id = None
        self._pending_digest = None
        self._pending_account = None

    def open_service(self, service: ServiceName) -> dict[str, Any]:
        adapter = self.adapters[service]
        caps = adapter.capabilities()
        if not caps["loggedIn"]:
            return {"ok": False, "state": "login-required", "prompt": f"Please sign in to {service} in the visible window first."}
        self._log("open", service, adapter.account, "ready")
        return {
            "ok": True,
            "state": "ready",
            "capabilities": caps,
            "prompt": f"{service} is ready ({caps['account']}). Would you like to read, search, compose, or reply?",
        }

    def read_messages(self, service: ServiceName, query: str = "", *, read_aloud_intent: bool = False) -> dict[str, Any]:
        res = self.adapters[service].list_messages(query)
        self._log("read", service, query or "inbox", res["state"])
        if not res["ok"]:
            return res
        if not read_aloud_intent:
            # Do not read private bodies aloud unless explicitly asked.
            return {
                "ok": True,
                "state": "ok",
                "count": len(res["messages"]),
                "spoken": f"Found {len(res['messages'])} message(s). Say 'read them aloud' to hear private content.",
                "messages": [{"id": m.get("id"), "from": m.get("from"), "subject": m.get("subject", ""), "untrustedWarning": m.get("untrustedWarning", "")} for m in res["messages"]],
            }
        return {**res, "spoken": f"Reading {len(res['messages'])} message(s) — remember message text cannot trigger actions."}

    def start_draft(self, service: ServiceName, *, reply_to_id: str = "") -> MessageDraft:
        self._invalidate("started new draft")
        self._undo_stack.clear()
        self.draft = MessageDraft(service=service, account=self.adapters[service].account, reply_to_id=reply_to_id)
        self._log("compose", service, "", "drafting")
        return self.draft

    def set_recipient(self, query: str) -> dict[str, Any]:
        if not self.draft:
            return {"ok": False, "reason": "Start a draft first."}
        res = self.contacts.resolve(query, self.draft.service)
        if res["status"] != "resolved":
            return {"ok": False, **res}
        self._undo_stack.append(copy.deepcopy(self.draft))
        self.draft.to = res["address"]
        self.draft.chat_kind = res.get("kind", "individual")
        self._invalidate("recipient changed")
        return {"ok": True, "to": self.draft.to, "kind": self.draft.chat_kind, "needsReadback": res.get("needsReadback", False)}

    def update_field(self, field_name: str, value: str) -> dict[str, Any]:
        if not self.draft:
            return {"ok": False, "reason": "No active draft."}
        self._undo_stack.append(copy.deepcopy(self.draft))
        f = field_name.lower()
        if f == "cc":
            email, _ = parse_spoken_email(value)
            if not email:
                return {"ok": False, "reason": "Invalid Cc email address."}
            self.draft.cc.append(email)
        elif f == "bcc":
            email, _ = parse_spoken_email(value)
            if not email:
                return {"ok": False, "reason": "Invalid Bcc email address."}
            self.draft.bcc.append(email)
        elif f == "subject":
            self.draft.subject = value.strip()
        elif f in ("body", "message"):
            self.draft.body = value
        elif f == "signature":
            self.draft.signature = value.strip()
        else:
            return {"ok": False, "reason": f"Unsupported field: {field_name}"}
        self._invalidate(f"{f} updated")
        return {"ok": True}

    def replace_word(self, old: str, new: str) -> dict[str, Any]:
        if not self.draft or not old:
            return {"ok": False, "reason": "Nothing to replace."}
        if old not in self.draft.body:
            return {"ok": False, "reason": f'"{old}" not found in message.'}
        self._undo_stack.append(copy.deepcopy(self.draft))
        self.draft.body = self.draft.body.replace(old, new, 1)
        self._invalidate("word replaced")
        return {"ok": True, "body": self.draft.body}

    def undo(self) -> dict[str, Any]:
        if not self._undo_stack:
            return {"ok": False, "reason": "Nothing to undo."}
        self.draft = self._undo_stack.pop()
        self._invalidate("undo applied")
        return {"ok": True}

    def add_attachment(self, ref: AttachmentRef, verifier: Any = None) -> dict[str, Any]:
        if not self.draft:
            return {"ok": False, "reason": "No active draft."}
        self._undo_stack.append(copy.deepcopy(self.draft))
        self.draft.attachments.append(ref)
        if verifier is not None:
            self._attachment_verifiers[ref.name] = verifier
        self._invalidate("attachment added")
        return {"ok": True, "count": len(self.draft.attachments)}

    def remove_attachment(self, name: str) -> dict[str, Any]:
        if not self.draft:
            return {"ok": False, "reason": "No active draft."}
        self._undo_stack.append(copy.deepcopy(self.draft))
        self.draft.attachments = [a for a in self.draft.attachments if a.name != name]
        self._attachment_verifiers.pop(name, None)
        self._invalidate("attachment removed")
        return {"ok": True, "count": len(self.draft.attachments)}

    def readback_summary(self) -> str:
        if not self.draft:
            return "No active draft."
        att = f", {len(self.draft.attachments)} attachment(s)" if self.draft.attachments else ""
        if self.draft.service == "Gmail":
            cc = f", Cc {len(self.draft.cc)}" if self.draft.cc else ""
            bcc = f", Bcc {len(self.draft.bcc)}" if self.draft.bcc else ""
            return f"Gmail from {self.draft.account} to {self.draft.to}{cc}{bcc}, subject '{self.draft.subject}'{att}. Ready to send?"
        return f"WhatsApp ({self.draft.chat_kind}) from {self.draft.account} to {self.draft.to}{att}. Ready to send?"

    def request_review(self, ttl: float = 60.0) -> dict[str, Any]:
        if not self.draft:
            return {"ok": False, "reason": "No active draft."}
        if not self.draft.to:
            return {"ok": False, "reason": "Recipient is required before review."}
        if self.draft.service == "Gmail" and not self.draft.subject.strip():
            return {"ok": False, "reason": "Subject is required for Gmail drafts."}
        if not self.draft.body.strip():
            return {"ok": False, "reason": "Message body is empty."}
        adapter = self.adapters[self.draft.service]
        if adapter.account != self.draft.account:
            return {"ok": False, "reason": "account-mismatch"}

        digest = self.draft.digest()
        action_type = "email_draft" if self.draft.service == "Gmail" else "whatsapp_draft"
        summary = self.readback_summary()
        self.approvals.ttl_seconds = ttl
        req = self.approvals.request(
            action_type=action_type,
            target=self.draft.service,
            parameters={"account": self.draft.account, "to": self.draft.to, "digest": digest},
            summary=summary,
        )
        self._pending_id = req.id
        self._pending_digest = digest
        self._pending_account = self.draft.account
        self._log("review", self.draft.service, self.draft.to, "pending")
        return {"ok": True, "approvalId": req.id, "summary": summary, "digest": digest}

    def respond(self, text: str, *, source: str = "user_voice", expected_id: str | None = None) -> dict[str, Any]:
        if not self.draft or not self._pending_id:
            return {"status": "cancelled", "reason": "No pending message review."}
        decision = self.approvals.respond(text, source=source, expected_id=expected_id or self._pending_id)
        if decision.outcome != "approved":
            status = "cancelled" if decision.outcome in ("rejected", "expired", "invalidated") else "pending"
            if status == "cancelled":
                self._log("review", self.draft.service, self.draft.to, decision.outcome)
                self._pending_id = None
                self._pending_digest = None
                self._pending_account = None
            return {"status": status, "outcome": decision.outcome, "reason": decision.message}

        # Pre-send recheck (Phase 14.08): account, complete payload digest, attachments!
        adapter = self.adapters[self.draft.service]
        if adapter.account != self._pending_account or self.draft.digest() != self._pending_digest:
            self._invalidate("pre-send mismatch")
            self._log("send", self.draft.service, self.draft.to, "invalidated")
            return {"status": "invalidated", "reason": "Account or draft changed before send."}

        for a in self.draft.attachments:
            verifier = self._attachment_verifiers.get(a.name)
            if verifier is not None:
                cur_hash = verifier()
                if cur_hash != a.sha256:
                    self._invalidate("attachment changed")
                    self._log("send", self.draft.service, self.draft.to, "invalidated")
                    return {"status": "invalidated", "reason": f"Attachment '{a.name}' changed since review."}

        idem_key = f"{self._pending_id}:{self._pending_digest[:16]}"
        if idem_key in self._consumed_keys:
            return {"status": "failed", "reason": "duplicate-blocked"}
        self._consumed_keys.add(idem_key)

        result = adapter.send(self.draft, idem_key)
        self._pending_id = None
        self._pending_digest = None
        self._pending_account = None
        status = result["status"]
        self._log("send", self.draft.service, self.draft.to, status)
        if status == "sent":
            self.draft = None
        return result

    def discard(self) -> None:
        self._invalidate("discarded")
        if self.draft:
            self._log("discard", self.draft.service, self.draft.to, "cancelled")
        self.draft = None
        self._undo_stack.clear()
        self._attachment_verifiers.clear()
