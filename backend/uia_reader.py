"""Prompt 273 — Bounded read-only Windows UI Automation adapter (uses installed uiautomation 2.0.29).

Always strips password/credential fields BEFORE returning values and enforces max_depth/max_nodes/timeout_ms.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict
import os
import time
from typing import Any


@dataclass(frozen=True)
class UIControl:
    id: str
    role: str
    name: str
    value: str | None
    enabled: bool
    selected: bool | None
    toggled: bool | None
    password: bool
    bounds: dict[str, int]
    depth: int


def sanitize_control_tree(raw_controls: list[dict[str, Any]], max_depth: int = 8, max_nodes: int = 200) -> list[UIControl]:
    """Filters sensitive password/secret fields and hidden nodes BEFORE anything reaches OCR/vision/LLM."""
    out: list[UIControl] = []
    for idx, c in enumerate(raw_controls):
        if len(out) >= max_nodes:
            break
        depth = int(c.get("depth", 0))
        if depth > max_depth:
            continue
        if c.get("offscreen") is True or c.get("visible") is False:
            continue
        role = str(c.get("role", "Control"))[:48]
        name = str(c.get("name", ""))[:160]
        is_pw = bool(
            c.get("is_password")
            or role.lower() in {"passwordbox", "password"}
            or any(k in name.lower() for k in ("password", "passcode", "otp", "pin", "api key", "secret", "cvv"))
        )
        # Never expose sensitive values — blank value immediately!
        value = None if is_pw else (None if c.get("value") is None else str(c.get("value"))[:300])
        raw_b = c.get("bounds") or {}
        bounds = {
            "x": int(raw_b.get("x", 0)),
            "y": int(raw_b.get("y", 0)),
            "w": max(0, int(raw_b.get("w", 0))),
            "h": max(0, int(raw_b.get("h", 0))),
        }
        out.append(UIControl(
            id=str(c.get("id") or f"uia-{idx}"),
            role=role,
            name=name,
            value=value,
            enabled=bool(c.get("enabled", True)),
            selected=None if c.get("selected") is None else bool(c.get("selected")),
            toggled=None if c.get("toggled") is None else bool(c.get("toggled")),
            password=is_pw,
            bounds=bounds,
            depth=depth,
        ))
    return out


def read_foreground_uia(max_depth: int = 5, max_nodes: int = 120, timeout_ms: int = 450) -> dict[str, Any]:
    """Best-effort live read-only Windows UI Automation capture; returns safe empty fallback if unavailable."""
    if os.name != "nt":
        return {"ok": False, "reason": "non-windows", "controls": []}
    started = time.monotonic()
    deadline = started + max(0.05, timeout_ms / 1000.0)
    try:
        import uiautomation as auto  # type: ignore
    except Exception:
        return {"ok": False, "reason": "uiautomation-missing", "controls": []}

    raw: list[dict[str, Any]] = []
    try:
        root = auto.GetForegroundControl()
        if root is None:
            return {"ok": False, "reason": "no-foreground-window", "controls": []}
        queue: list[tuple[Any, int]] = [(root, 0)]
        while queue and len(raw) < max_nodes and time.monotonic() < deadline:
            ctrl, depth = queue.pop(0)
            if depth > max_depth:
                continue
            try:
                rect = ctrl.BoundingRectangle
                is_pw = bool(getattr(ctrl, "IsPassword", False))
                raw.append({
                    "role": ctrl.ControlTypeName,
                    "name": ctrl.Name or "",
                    "is_password": is_pw,
                    "offscreen": bool(getattr(ctrl, "IsOffscreen", False)),
                    "enabled": bool(getattr(ctrl, "IsEnabled", True)),
                    "bounds": {"x": rect.left, "y": rect.top, "w": rect.width(), "h": rect.height()},
                    "depth": depth,
                })
                if depth < max_depth:
                    for child in ctrl.GetChildren():
                        queue.append((child, depth + 1))
                        if len(queue) + len(raw) >= max_nodes * 2:
                            break
            except Exception:
                continue
    except Exception as exc:
        return {"ok": False, "reason": f"uia-error:{type(exc).__name__}", "controls": []}

    controls = sanitize_control_tree(raw, max_depth=max_depth, max_nodes=max_nodes)
    return {
        "ok": True,
        "elapsedMs": round((time.monotonic() - started) * 1000, 1),
        "truncated": time.monotonic() >= deadline or len(raw) >= max_nodes,
        "controls": [asdict(c) for c in controls],
    }
