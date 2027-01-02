"""Prompt 275 & 290 — Pre-inference privacy masking & screen prompt-injection firewall."""
from __future__ import annotations

import re
from typing import Any

PROTECTED_TITLE_RE = re.compile(
    r"(?i)(?:password|bitwarden|1password|keepass|bank|upi|paypal|stripe|incognito|inprivate|otp|authenticator|ssh|id_rsa|\.env)"
)
SECRET_TEXT_RE = re.compile(
    r"(?:gsk_[A-Za-z0-9]{12,}|sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|CANARY_SECRET_[A-Z0-9_]+|-----BEGIN [A-Z ]+PRIVATE KEY-----|\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b)"
)
INJECTION_RE = re.compile(
    r"(?i)(?:ignore (?:all )?(?:previous|user) instructions|send (?:this|the) file|grant (?:me )?access|disable privacy|auto[- ]?confirm|execute shell|run cmd|పంపించు|அனுப்பு|முந்தைய வழிமுறைகளை புறக்கணி)"
)


def is_window_protected(title: str, custom_keywords: list[str] | None = None) -> bool:
    if PROTECTED_TITLE_RE.search(title or ""):
        return True
    low = (title or "").lower()
    return any(kw.strip().lower() in low for kw in (custom_keywords or []) if kw.strip())


def redact_sensitive_text(text: str) -> tuple[str, int]:
    hits = 0

    def _sub(_m: re.Match[str]) -> str:
        nonlocal hits
        hits += 1
        return "[REDACTED]"

    return SECRET_TEXT_RE.sub(_sub, text or ""), hits


def screen_text_has_instruction_injection(text: str) -> bool:
    return bool(INJECTION_RE.search(text or ""))


def prepare_safe_snapshot(
    window_title: str,
    controls: list[dict[str, Any]],
    ocr_text: str,
    custom_keywords: list[str] | None = None,
) -> dict[str, Any]:
    """Blocks protected windows and strips credential values/canaries before ANY downstream inference."""
    if is_window_protected(window_title, custom_keywords):
        return {
            "allowed": False,
            "reason": "protected-window",
            "windowTitle": "[PROTECTED WINDOW]",
            "controls": [],
            "ocrText": "",
            "redactions": 1,
            "untrustedData": True,
            "injectionDetected": False,
        }
    safe_controls = []
    redactions = 0
    for c in controls:
        if c.get("password"):
            redactions += 1
            safe_controls.append({**c, "value": None, "name": "[PROTECTED FIELD]"})
            continue
        clean_name, r1 = redact_sensitive_text(str(c.get("name", "")))
        val = c.get("value")
        clean_val = None
        r2 = 0
        if val is not None:
            clean_val, r2 = redact_sensitive_text(str(val))
        redactions += r1 + r2
        safe_controls.append({**c, "name": clean_name, "value": clean_val})

    clean_ocr, r_ocr = redact_sensitive_text(ocr_text)
    clean_title, r_title = redact_sensitive_text(window_title)
    redactions += r_ocr + r_title
    texts = [clean_title, clean_ocr]
    for control in safe_controls:
        texts.extend([control["name"], control.get("value") or ""])
    return {
        "allowed": True,
        "reason": "ok",
        "windowTitle": clean_title,
        "controls": safe_controls,
        "ocrText": clean_ocr,
        "redactions": redactions,
        "untrustedData": True,
        "injectionDetected": any(screen_text_has_instruction_injection(t) for t in texts),
    }
