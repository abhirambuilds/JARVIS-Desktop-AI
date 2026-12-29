"""Phase 13.07 / 13.08 — Explicit opt-in personal preference memory.

Never automatically memorizes transcripts, secrets, inbox contents, or inferred traits.
Distinguishes transient session notes from explicitly approved saved preferences.
"""

from __future__ import annotations

import json
import sys
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Any

_SECRET_PATTERNS = re.compile(
    r"(?i)(?:api[_ -]?key|password|passcode|secret|token|bearer\s+\S+|gsk_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9]{10,}|AIza[A-Za-z0-9_-]{10,}|\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b)"
)


class PersonalMemoryStore:
    def __init__(self, path: Path | None = None):
        self._path = Path(path) if path else None
        self._lock = threading.RLock()
        self._unreadable = False
        self._items: dict[str, dict[str, Any]] = {}
        self._session_only: dict[str, dict[str, Any]] = {}
        if self._path and self._path.is_file():
            self._load()

    def _load(self) -> None:
        if not self._path:
            return
        try:
            data = self._path.read_bytes()
            protected = data.startswith(b"DPAPI1:")
            if protected:
                import win32crypt
                data = win32crypt.CryptUnprotectData(data[7:], None, None, None, 1)[1]
            raw = json.loads(data)
            if not isinstance(raw, dict) or not all(isinstance(v, dict) and "text" in v and "createdAt" in v for v in raw.values()):
                raise ValueError("Invalid preferences")
            self._items = raw
            if sys.platform == "win32" and not protected:
                self._save()
        except Exception:
            # Preserve the original if damaged or protected by a different account.
            self._items = {}
            self._unreadable = True

    def _save(self) -> None:
        if not self._path:
            return
        if self._unreadable:
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._path.with_suffix(".tmp")
        data = json.dumps(self._items).encode()
        if sys.platform == "win32":
            import win32crypt
            data = b"DPAPI1:" + win32crypt.CryptProtectData(data, "JARVIS", None, None, None, 1)
        tmp.write_bytes(data)
        tmp.replace(self._path)

    def remember(
        self,
        text: str,
        *,
        category: str = "preference",
        scope: str = "saved",  # session | saved
        explicit_approval: bool = False,
        ttl_days: int | None = None,
    ) -> dict[str, Any]:
        clean = text.strip()
        if not clean:
            return {"ok": False, "error": "Nothing to remember."}
        if _SECRET_PATTERNS.search(clean):
            return {"ok": False, "error": "Refused to store potential secret, password, or card number."}
        if scope not in ("saved", "session") or (scope == "saved" and self._unreadable):
            return {"ok": False, "error": "Saved preferences unavailable. Use this session only."}
        if scope == "saved" and explicit_approval is not True:
            return {"ok": False, "error": "Explicit user review is required before saving personal memory."}
        now = time.time()
        item = {
            "id": uuid.uuid4().hex[:10],
            "text": clean[:240],
            "category": category,
            "scope": scope,
            "createdAt": now,
            "expiresAt": (now + ttl_days * 86400) if ttl_days and ttl_days > 0 else None,
        }
        with self._lock:
            if scope == "session":
                self._session_only[item["id"]] = item
            else:
                self._items[item["id"]] = item
                self._save()
        return {"ok": True, "item": item}

    def prune_expired(self, now: float | None = None) -> int:
        ts = time.time() if now is None else now
        removed = 0
        with self._lock:
            for store in (self._items, self._session_only):
                expired = [k for k, v in store.items() if v.get("expiresAt") and v["expiresAt"] <= ts]
                for k in expired:
                    del store[k]
                    removed += 1
            if removed and self._path:
                self._save()
        return removed

    def recall(self, query: str = "", *, include_session: bool = True, now: float | None = None) -> list[dict[str, Any]]:
        self.prune_expired(now)
        q = query.strip().lower()
        with self._lock:
            pool = list(self._items.values()) + (list(self._session_only.values()) if include_session else [])
        if not q:
            return sorted(pool, key=lambda i: i["createdAt"], reverse=True)
        return [i for i in pool if q in i["text"].lower() or q in i["category"].lower()]

    def forget(self, item_id_or_text: str) -> dict[str, Any]:
        needle = item_id_or_text.strip().lower()
        if not needle:
            return {"ok": False, "removed": 0}
        removed = 0
        with self._lock:
            for store in (self._items, self._session_only):
                hits = [k for k, v in store.items() if k == needle or needle == v["text"].lower()]
                for k in hits:
                    del store[k]
                    removed += 1
            if removed and self._path:
                self._save()
        return {"ok": removed > 0, "removed": removed}

    def clear_all(self) -> None:
        with self._lock:
            self._items.clear()
            self._session_only.clear()
            if self._path:
                self._save()
