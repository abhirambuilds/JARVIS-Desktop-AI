"""Prompt 274 & 279 — Unified multi-monitor geometry model & bounded region change detection."""
from __future__ import annotations

from dataclasses import dataclass
import hashlib


@dataclass(frozen=True)
class Rect:
    x: float
    y: float
    w: float
    h: float

    def contains(self, px: float, py: float) -> bool:
        return self.x <= px <= self.x + self.w and self.y <= py <= self.y + self.h


def logical_to_physical(rect: Rect, dpi_scale: float, origin_x: float = 0.0, origin_y: float = 0.0) -> Rect:
    if dpi_scale <= 0:
        raise ValueError("dpi_scale must be > 0")
    return Rect(
        x=(rect.x - origin_x) * dpi_scale,
        y=(rect.y - origin_y) * dpi_scale,
        w=rect.w * dpi_scale,
        h=rect.h * dpi_scale,
    )


def physical_to_logical(rect: Rect, dpi_scale: float, origin_x: float = 0.0, origin_y: float = 0.0) -> Rect:
    if dpi_scale <= 0:
        raise ValueError("dpi_scale must be > 0")
    return Rect(
        x=rect.x / dpi_scale + origin_x,
        y=rect.y / dpi_scale + origin_y,
        w=rect.w / dpi_scale,
        h=rect.h / dpi_scale,
    )


def window_to_crop(rect: Rect, crop: Rect) -> Rect | None:
    """Clamps a display-space control rect into crop-local coordinates; returns None if outside crop."""
    x0 = max(rect.x, crop.x)
    y0 = max(rect.y, crop.y)
    x1 = min(rect.x + rect.w, crop.x + crop.w)
    y1 = min(rect.y + rect.h, crop.y + crop.h)
    if x1 <= x0 or y1 <= y0:
        return None
    return Rect(x=x0 - crop.x, y=y0 - crop.y, w=x1 - x0, h=y1 - y0)


def region_signature(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


class ScreenDiffCache:
    """Prompt 279 — Skips redundant inference when region content hash is unchanged."""

    def __init__(self) -> None:
        self._last_sig: dict[str, str] = {}

    def has_changed(self, region_id: str, payload: bytes) -> bool:
        sig = region_signature(payload)
        prev = self._last_sig.get(region_id)
        self._last_sig[region_id] = sig
        return prev != sig

    def clear(self) -> None:
        self._last_sig.clear()
