"""Phase 15 — Delegate work to other AI tools (ChatGPT / Claude / local-only),
isolated project workspace with patch-set rollback, explicit test runner, and
loopback preview server with synthetic expense-tracker demo.
"""

from __future__ import annotations

import difflib
import hashlib
import http.server
import io
import os
import re
import socketserver
import subprocess
import sys
import shutil
from pathlib import PureWindowsPath
import threading
import time
import urllib.request
import uuid
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from approval import ApprovalEngine

ProviderId = Literal["ChatGPT", "Claude", "LocalQwen"]
HandoffState = Literal["prepared", "entered", "submitted", "awaiting-response", "complete", "unknown", "cancelled"]

MAX_FILE_BYTES = 1 * 1024 * 1024
MAX_WORKSPACE_BYTES = 20 * 1024 * 1024
_SECRET_LINE = re.compile(r"(?i)(?:api[_ -]?key|password|secret|token|bearer\s+\S+|gsk_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9]{10,})")
_ALLOWED_COMMANDS = frozenset({"python", "node"})


def redact_secrets(text: str) -> str:
    return "\n".join("[REDACTED SECRET LINE]" if _SECRET_LINE.search(line) else line for line in text.splitlines())


@dataclass
class ProviderSpec:
    id: ProviderId
    label: str
    composer_url: str
    available: bool
    account: str
    manual_paste_only: bool
    supports_local_only: bool


DEFAULT_PROVIDERS: dict[ProviderId, ProviderSpec] = {
    "ChatGPT": ProviderSpec("ChatGPT", "ChatGPT (visible browser composer)", "https://chatgpt.com", True, "signed-in-browser", True, False),
    "Claude": ProviderSpec("Claude", "Claude (visible browser composer)", "https://claude.ai", True, "signed-in-browser", True, False),
    "LocalQwen": ProviderSpec("LocalQwen", "Local Qwen3 4B (offline)", "http://127.0.0.1:11434", True, "local-device", False, True),
}


@dataclass
class HandoffRecord:
    handoff_id: str
    provider: ProviderId
    prompt: str  # kept verbatim, including code & newlines
    attachments: list[dict[str, str]]
    destination_url: str  # never contains sensitive prompt query string!
    state: HandoffState
    conversation_id: str = ""
    response_text: str = ""
    response_untrusted: bool = True
    created_at: float = field(default_factory=time.time)


class DelegationManager:
    def __init__(self, providers: dict[ProviderId, ProviderSpec] | None = None, approvals: ApprovalEngine | None = None):
        self.providers = dict(providers or DEFAULT_PROVIDERS)
        self.approvals = approvals or ApprovalEngine()
        self.last_prompt = ""
        self.records: dict[str, HandoffRecord] = {}
        self._pending: tuple[str, str] | None = None  # (approval_id, handoff_id)

    def registry(self) -> list[dict[str, Any]]:
        return [
            {
                "id": p.id, "label": p.label, "destination": p.composer_url,
                "available": p.available, "account": p.account,
                "manualPasteOnly": p.manual_paste_only, "localOnly": p.supports_local_only,
            }
            for p in self.providers.values()
        ]

    def prepare(
        self,
        provider: ProviderId,
        prompt: str | None = None,
        *,
        sources: list[dict[str, str]] | None = None,
        shorten: bool = False,
    ) -> dict[str, Any]:
        spec = self.providers.get(provider)
        if not spec or not spec.available:
            return {"ok": False, "error": f"Provider {provider} is unavailable."}
        body = self.last_prompt if prompt is None else prompt
        if not body or not body.strip():
            return {"ok": False, "error": "Provide a prompt first."}
        if shorten:
            lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
            body = " ".join(lines)[:240]
        # Preserve literal prompt; redact secrets only in attached excerpts!
        clean_sources = [
            {"name": str(s.get("name", "excerpt"))[:80], "excerpt": redact_secrets(str(s.get("excerpt", ""))[:4000])}
            for s in (sources or [])
        ]
        # SECURITY: never place prompt content inside URL query strings!
        dest = spec.composer_url
        assert "?" not in dest
        hid = uuid.uuid4().hex[:10]
        rec = HandoffRecord(hid, provider, body, clean_sources, dest, "prepared")
        self.records[hid] = rec
        self.last_prompt = body
        req = self.approvals.request(
            action_type="ai_prompt",
            target=provider,
            parameters={"handoffId": hid, "destination": dest, "promptHash": hashlib.sha256(body.encode("utf-8")).hexdigest()},
            summary=f"Share prompt ({len(body)} chars, {len(clean_sources)} attachment(s)) with {provider} at {dest}?",
        )
        self._pending = (req.id, hid)
        return {"ok": True, "handoffId": hid, "approvalId": req.id, "destination": dest, "prompt": body, "attachments": clean_sources, "state": rec.state}

    def confirm_handoff(self, text: str, *, expected_destination: str | None = None, source: str = "user_voice") -> dict[str, Any]:
        if not self._pending:
            return {"ok": False, "state": "cancelled", "error": "No pending delegation review."}
        app_id, hid = self._pending
        rec = self.records[hid]
        if expected_destination and expected_destination != rec.destination_url:
            self.approvals.clear()
            self._pending = None
            rec.state = "cancelled"
            return {"ok": False, "state": "cancelled", "error": "Destination changed — review invalidated."}
        decision = self.approvals.respond(text, source=source, expected_id=app_id)
        if decision.outcome != "approved":
            if decision.outcome in ("rejected", "expired", "invalidated"):
                rec.state = "cancelled"
                self._pending = None
            return {"ok": False, "state": rec.state, "error": decision.message}
        self._pending = None
        spec = self.providers[rec.provider]
        # Visible browser composer uses manual paste honestly (never claims automated remote submit without API).
        rec.state = "entered" if spec.manual_paste_only else "submitted"
        return {"ok": True, "handoffId": hid, "state": rec.state, "destination": rec.destination_url, "manualPaste": spec.manual_paste_only}

    def import_response(self, handoff_id: str, text: str, *, conversation_id: str = "") -> dict[str, Any]:
        rec = self.records.get(handoff_id)
        if not rec or rec.state in ("complete", "cancelled"):
            return {"ok": False, "error": "Unknown or cancelled handoff."}
        if rec.conversation_id and rec.conversation_id != conversation_id:
            return {"ok": False, "error": "Stale answer from a different conversation ignored."}
        rec.conversation_id = conversation_id or rec.conversation_id
        rec.response_text = text
        rec.response_untrusted = True
        rec.state = "complete"
        return {"ok": True, "untrusted": True, "state": rec.state}


class SafeProjectWorkspace:
    """Isolated project folder with zip-slip/symlink/size guards, diff tree, and patch rollback."""

    def __init__(self, root: Path):
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self._preview: tuple[dict, dict] | None = None
        self._written: dict[str, dict[str, bytes]] = {}
        self._snapshots: dict[str, dict[str, bytes | None]] = {}

    def _safe_path(self, rel: str) -> Path:
        if not rel or rel.startswith(("/", "\\")) or ":" in rel.split("/")[0]:
            raise ValueError("Absolute or drive-prefixed path rejected.")
        if any(p in {"", ".", ".."} or ":" in p or p.endswith((" ", ".")) or (os.path.isreserved(p) if hasattr(os.path, "isreserved") else PureWindowsPath(p).is_reserved())
               for p in rel.replace("\\", "/").split("/")):
            raise ValueError("Unsupported file name.")
        target = (self.root / rel).resolve()
        if not str(target).startswith(str(self.root) + os.sep) and target != self.root:
            raise ValueError("Path escapes isolated workspace.")
        # Reject symlink components inside workspace
        cur = self.root
        for part in Path(rel).parts:
            cur = cur / part
            if cur.is_symlink() or getattr(cur, "is_junction", lambda: False)():
                raise ValueError("Symlink path rejected.")
        if target.is_file() and (target.stat().st_nlink != 1 or target.stat().st_size > MAX_FILE_BYTES):
            raise ValueError("Unsafe file or file too large.")
        return target

    def write_file(self, rel: str, data: bytes) -> Path:
        if len(data) > MAX_FILE_BYTES:
            raise ValueError("File exceeds 1 MiB limit.")
        target = self._safe_path(rel)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return target

    def import_zip_bytes(self, raw_zip: bytes) -> list[str]:
        imported: list[str] = []
        total = 0
        staged = {}
        with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                # Reject Unix symlink entries (mode 0o120000)
                if (info.external_attr >> 16) & 0o170000 == 0o120000:
                    raise ValueError(f"Symlink entry blocked: {info.filename}")
                if info.file_size > MAX_FILE_BYTES:
                    raise ValueError(f"Entry exceeds 1 MiB limit: {info.filename}")
                total += info.file_size
                if total > MAX_WORKSPACE_BYTES:
                    raise ValueError("Archive exceeds workspace cap.")
                target = self._safe_path(info.filename)
                if target.exists() or target in staged or len(staged) >= 512:
                    raise ValueError(f"Refusing to overwrite existing file: {info.filename}")
                data = zf.read(info)
                if len(data) > MAX_FILE_BYTES:
                    raise ValueError(f"Decompressed entry too large: {info.filename}")
                staged[target] = data
                imported.append(info.filename)
        if any(p in staged for target in staged for p in target.parents):
            raise ValueError("File and directory collision")
        for target, data in staged.items():
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as f:
                f.write(data)
        return imported

    def file_tree(self) -> list[str]:
        return sorted(
            str(p.relative_to(self.root)).replace("\\", "/")
            for p in self.root.rglob("*")
            if p.is_file()
        )

    def preview_changeset(self, proposed: dict[str, str]) -> dict[str, Any]:
        self._preview = None
        sizes = [len(t.encode()) for t in proposed.values()]
        if max(sizes, default=0)>MAX_FILE_BYTES or sum(sizes)>MAX_WORKSPACE_BYTES:
            raise ValueError("Proposal exceeds workspace bounds.")
        paths = {self._safe_path(rel) for rel in proposed}
        if len(paths)!=len(proposed) or any(p in paths for target in paths for p in target.parents):
            raise ValueError("Ambiguous file paths.")
        diffs: dict[str, str] = {}
        expected_hashes: dict[str, str | None] = {}
        for rel, new_text in proposed.items():
            target = self._safe_path(rel)
            if target.exists():
                raw = target.read_bytes()
                expected_hashes[rel] = hashlib.sha256(raw).hexdigest()
                old_lines = raw.decode("utf-8", errors="replace").splitlines(keepends=True)
            else:
                expected_hashes[rel] = None
                old_lines = []
            new_lines = new_text.splitlines(keepends=True)
            diffs[rel] = "".join(difflib.unified_diff(old_lines, new_lines, fromfile=f"a/{rel}", tofile=f"b/{rel}"))
        self._preview = (dict(proposed), dict(expected_hashes))
        return {"files": sorted(proposed.keys()), "diffs": diffs, "expectedHashes": expected_hashes}

    def apply_changeset(
        self,
        proposed: dict[str, str],
        expected_hashes: dict[str, str | None],
        accepted_files: list[str],
    ) -> dict[str, Any]:
        if not accepted_files:
            return {"ok": True, "applied": []}
        if (self._preview != (proposed, expected_hashes) or len(set(accepted_files)) != len(accepted_files)
                or not set(accepted_files).issubset(proposed)):
            return {"ok": False, "error": "Review the exact changes first."}
        self._preview = None
        # Pre-check conflict on every accepted file before writing any byte.
        for rel in accepted_files:
            if rel not in proposed:
                continue
            target = self._safe_path(rel)
            cur_hash = hashlib.sha256(target.read_bytes()).hexdigest() if target.exists() else None
            if cur_hash != expected_hashes.get(rel):
                return {"ok": False, "error": f"Conflict detected in {rel} — file changed since preview."}

        snap_id = uuid.uuid4().hex[:10]
        snap: dict[str, bytes | None] = {}
        applied: list[str] = []
        for rel in accepted_files:
            if rel not in proposed:
                continue
            target = self._safe_path(rel)
            snap[rel] = target.read_bytes() if target.exists() else None
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(proposed[rel].encode())
            applied.append(rel)
        self._written[snap_id] = {rel: proposed[rel].encode() for rel in applied}
        self._snapshots[snap_id] = snap
        return {"ok": True, "snapshotId": snap_id, "applied": applied}

    def rollback(self, snapshot_id: str) -> dict[str, Any]:
        snap = self._snapshots.get(snapshot_id)
        if snap is None:
            return {"ok": False, "error": "Snapshot not found."}
        for rel, expected in self._written[snapshot_id].items():
            path = self._safe_path(rel)
            if not path.is_file() or path.read_bytes() != expected:
                return {"ok": False, "error": "Files changed since application."}
        del self._written[snapshot_id], self._snapshots[snapshot_id]
        for rel, old_bytes in snap.items():
            target = self._safe_path(rel)
            if old_bytes is None:
                target.unlink(missing_ok=True)
            else:
                target.write_bytes(old_bytes)
        return {"ok": True, "restored": sorted(snap.keys())}


def run_explicit_check(argv: list[str], cwd: Path, timeout: float = 15.0, *, trusted_fixture: bool = False) -> dict[str, Any]:
    """Run an explicit allowlisted command without shell=True, with minimal env and output bounds."""
    if not argv or not all(isinstance(a, str) for a in argv):
        return {"ok": False, "error": "Invalid argv."}
    # Never expose this fixture runner to renderer requests or imported projects.
    if trusted_fixture is not True or argv[0] not in ("node", sys.executable):
        return {"ok": False, "error": "Only trusted development fixtures are supported."}
    executable = sys.executable if argv[0] == sys.executable else shutil.which("node")
    if not executable or Path(executable).resolve().is_relative_to(Path(cwd).resolve()):
        return {"ok": False, "error": "Trusted runtime unavailable."}
    argv = [executable, *argv[1:]]
    exe_name = Path(argv[0]).stem.lower()
    if exe_name not in _ALLOWED_COMMANDS:
        return {"ok": False, "error": f"Executable '{exe_name}' is not allowlisted."}
    minimal_env = {k: v for k, v in os.environ.items() if k in ("PATH", "SYSTEMROOT", "TEMP", "TMP", "PYTHONUTF8")}
    try:
        proc = subprocess.run(
            argv,
            cwd=str(cwd),
            env=minimal_env,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return {
            "ok": proc.returncode == 0,
            "returncode": proc.returncode,
            "stdout": proc.stdout[:8192],
            "stderr": proc.stderr[:4096],
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Timed out after {timeout}s."}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


class LocalPreviewServer:
    """Loopback-only HTTP preview server with health check and guaranteed teardown."""

    def __init__(self, directory: Path):
        self.directory = Path(directory).resolve()
        self._httpd: socketserver.TCPServer | None = None
        self._thread: threading.Thread | None = None
        self.url = ""

    def start(self) -> str:
        root_dir = str(self.directory)

        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, directory=root_dir, **kwargs)

            def log_message(self, _fmt, *_args):
                pass

        self._httpd = socketserver.TCPServer(("127.0.0.1", 0), Handler)
        port = self._httpd.server_address[1]
        self.url = f"http://127.0.0.1:{port}"
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()
        return self.url

    def health_check(self) -> dict[str, Any]:
        if not self.url:
            return {"ok": False, "error": "Not started."}
        with urllib.request.urlopen(self.url + "/", timeout=5) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return {"ok": resp.status == 200, "status": resp.status, "length": len(body), "body": body}

    def stop(self) -> None:
        if self._httpd:
            self._httpd.shutdown()
            self._httpd.server_close()
            self._httpd = None
        if self._thread:
            self._thread.join(timeout=3)
            self._thread = None


SYNTHETIC_EXPENSE_TRACKER: dict[str, str] = {
    "index.html": """<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><title>DEMO Expense Tracker</title></head>
<body>
  <h1>Expense Tracker (SYNTHETIC DEMO)</h1>
  <form id="f"><input id="label" placeholder="Item"/><input id="amt" type="number" step="0.01"/><button>Add</button></form>
  <p>Total: $<span id="total">0.00</span></p>
  <ul id="list"></ul>
  <script src="app.js"></script>
</body></html>
""",
    "app.js": """const items = [];
function total() { return items.reduce((s, x) => s + x.amount, 0); }
function addExpense(label, amount) {
  const n = Number(amount);
  if (!label || !Number.isFinite(n) || n < 0) return false;
  items.push({ id: items.length + 1, label, amount: n });
  return true;
}
function editExpense(id, label, amount) {
  const found = items.find(x => x.id === id);
  if (!found || Number(amount) < 0) return false;
  found.label = label; found.amount = Number(amount); return true;
}
function removeExpense(id) {
  const idx = items.findIndex(x => x.id === id);
  if (idx < 0) return false;
  items.splice(idx, 1); return true;
}
if (typeof module !== 'undefined') module.exports = { items, total, addExpense, editExpense, removeExpense };
""",
}
