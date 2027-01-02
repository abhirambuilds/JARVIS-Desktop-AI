"""Prompts 271, 272, 276, 278 & 280 — Visible sharing session, foreground identity, fused evidence & descriptions."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from screen_privacy import prepare_safe_snapshot

ShareScope = Literal["stopped", "active-window", "region", "whole-display"]


@dataclass
class ForegroundWindow:
    hwnd: int
    pid: int
    title: str
    minimized: bool = False


class ScreenShareSession:
    """Explicit, revocable screen-sharing scope manager (never silently expands to whole display)."""

    def __init__(self) -> None:
        self.scope: ShareScope = "stopped"
        self.paused = False
        self.intended: ForegroundWindow | None = None

    def start(self, scope: ShareScope, window: ForegroundWindow | None = None) -> None:
        self.scope = scope
        self.paused = False
        if window is not None and not window.minimized:
            self.intended = window

    def pause(self) -> None:
        self.paused = True

    def stop(self) -> None:
        self.scope = "stopped"
        self.paused = False
        self.intended = None

    def can_read(self, current: ForegroundWindow | None) -> tuple[bool, str]:
        if self.scope == "stopped" or self.paused:
            return False, "session-inactive"
        if current is None or current.minimized:
            return False, "window-minimized-or-missing"
        if self.intended and current.hwnd == self.intended.hwnd and current.pid != self.intended.pid:
            return False, "recycled-hwnd-rejected"
        return True, "ok"


def fuse_scene_evidence(
    window_title: str,
    controls: list[dict],
    ocr_lines: list[dict],
    pointer_xy: tuple[float, float] | None = None,
) -> dict:
    """Combines UIA controls + OCR lines conservatively, flagging contradictions."""
    safe = prepare_safe_snapshot(window_title, controls, "\n".join(str(x.get("text", "")) for x in ocr_lines))
    if not safe["allowed"]:
        return {"ok": False, "reason": safe["reason"], "items": [], "conflicts": [], "summary": "Protected window — reading declined."}

    items = []
    conflicts = []
    for c in safe["controls"]:
        items.append({
            "source": "uia",
            "id": c.get("id"),
            "role": c.get("role"),
            "label": c.get("name"),
            "enabled": bool(c.get("enabled", True)),
            "bounds": c.get("bounds"),
            "confidence": 0.96 if not c.get("password") else 0.0,
        })
    for idx, line in enumerate(ocr_lines):
        txt = str(line.get("text", ""))
        b = line.get("bounds") or {}
        # Detect disagreement when OCR text differs significantly from overlapping UIA control label.
        for c in items:
            cb = c.get("bounds") or {}
            if cb.get("w") and abs(cb.get("x", 0) - b.get("x", 0)) < 16 and abs(cb.get("y", 0) - b.get("y", 0)) < 16:
                if c["label"] and txt and c["label"].strip().lower() != txt.strip().lower():
                    conflicts.append({"uiaLabel": c["label"], "ocrText": txt, "id": c["id"]})
        items.append({"source": "ocr", "id": f"ocr-{idx}", "role": "Text", "label": txt, "bounds": b, "confidence": 0.8})

    point_hits = []
    if pointer_xy is not None:
        px, py = pointer_xy
        for it in items:
            b = it.get("bounds") or {}
            if b.get("w", 0) > 0 and b["x"] <= px <= b["x"] + b["w"] and b["y"] <= py <= b["y"] + b["h"]:
                point_hits.append(it["id"])

    disabled = [c["label"] for c in items if c["source"] == "uia" and not c.get("enabled", True)]
    return {
        "ok": True,
        "items": items,
        "conflicts": conflicts,
        "pointHits": point_hits,
        "ambiguousPointer": len(point_hits) > 1,
        "disabledControls": disabled,
        "injectionDetected": safe["injectionDetected"],
        "redactions": safe["redactions"],
        "summary": f"{len(safe['controls'])} control(s), {len(ocr_lines)} text line(s), {len(disabled)} disabled, {len(conflicts)} conflict(s).",
    }
