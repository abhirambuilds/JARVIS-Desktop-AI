# Phase 06 — Natural Conversation & Spoken Approval (`GEMINI-06-CONVERSATION`)

> Phase 06 foundation implemented under owner authorization. Phase 05 remains pending final Codex and owner review. No Phase 07+ features were started, no personal accounts or external actions were tested, and nothing was committed or pushed.

## Architecture

Strictly separated pipeline (no shell execution, no arbitrary code, no new dependencies):

1. **Transcription** — existing `backend/command_speech.py`, `backend/workload.py`, `/voice/recognize` (preserved).
2. **Intent recognition** — new [backend/intent.py](../backend/intent.py):
   - Fast deterministic path (`recognize_intent()`) running in `< 0.25 ms` per utterance for common commands, natural/Indian English variations, clock/calendar/math/realtime info, camera/voice/media controls, multi-app batches, incomplete/ambiguous phrases, negation, meta-questions, approvals/cancels, and multi-turn corrections.
   - Optional validated local-model fallback (`recognize_intent_with_model()`) using existing `qwen3:4b` with JSON schema output and strict post-validation.
   - Untrusted-source firewall blocking `model_output`, `document`, and `webpage` sources from authorizing commands (`parser="firewall"`, `intent_type="ignored"`, `confidence=0.0`).
3. **Entity extraction** — canonical application names strictly resolved against the existing `TARGETS` / `ALIASES` registry (longest-alias-first). Exact casing, numbers, mathematical expressions (`2.5 + 1`), and search queries (`C++ & RLC circuits #2`, `Kirchhoff's laws`) are preserved intact.
4. **Validation (`validate_intent()`)** — Pydantic `StructuredIntent` (`extra="forbid"`, `strict=True`) with fields: `intent_type`, `application`, `action`, `parameters`, `confidence`, `requires_clarification`, `requires_confirmation`, `clarification`, `source`, `parser`. Enforces allowed sources, closed action allow-lists, target registry membership, and sensitive-search filtering (`PROTECTED`).
5. **Execution (`execute_intent()`)** — delegates solely to existing `DesktopActions` (`WM_CLOSE` only, `shell=False`, preview support intact). Tracks short-lived `ConversationContext` (`90 s` TTL) for corrections and pending confirmations.

## Server Integration

- **[backend/server.py](../backend/server.py)**
  - Added `POST /voice/intent` (local token + origin required) returning structured `StructuredIntent` JSON and optional safe execution (`execute=true`, honoring `source`, `preview`, and `JARVIS_ACTION_PREVIEW`).
  - Routed `POST /voice/command` through `recognize_intent()` + `execute_intent()` using shared `conversation` context so natural phrasing, negation, meta-questions, clarifications, and corrections work seamlessly for both voice and typed commands while preserving Phase 05 responses (`camera_control`/`voice_control` stay delegated to the renderer).

## Key Behaviors Implemented
- **Natural & Indian English variations:** `"Open WhatsApp"`, `"Can you open WhatsApp?"`, `"Could you please bring up WhatsApp?"`, `"I want to use WhatsApp"`, `"Launch my WhatsApp"`, `"Jarvis, get WhatsApp for me"`, `"Hey Friday, kindly open Gmail"`, `"Please open WhatsApp yaar"`, `"I'd like to use Chrome"`, `"Let me check my mail"`, `"Pull up Calculator"`, `"Pop open Notepad"`, `"Fire up VS Code"`, `"Hop over to GitHub"`, `"Put on Spotify"`, `"Bring back Calculator"`, `"Open MS Word/Excel/PowerPoint"`, etc.
- **Incomplete & ambiguous handling:** `"Open the app."` / `"Launch it"` → `"Which application would you like me to open?"`; `"Close that."` → `"Which window should I close?"`; `"Search Google"` → `"What would you like me to search for?"`; `"Open code"` / `"Delete my files"` / `"Shut down Windows"` safely clarify/refuse.
- **Multi-turn corrections:** `"Open Chrome"` → `"Sorry, I meant Edge"` (records `Edge` in context) → `"Actually, close it"` (`requires_confirmation=True`, `application="Edge"`); `"Search Google for calculus"` → `"No, I meant linear algebra"`.
- **Meta-questions vs commands:** `"How do I close Chrome?"`, `"Can you explain how to open WhatsApp?"`, `"What does activate Halo Desk do?"`, etc. classify as `intent_type="question"` and never execute.
- **Negation:** `"Don't open WhatsApp"`, `"Do not close Calculator"`, `"Never activate Halo Desk"`, `"I don't want to open YouTube"`, `"Actually, don't open it"`, etc. classify as `intent_type="negated"` and never execute.
- **Untrusted-source firewall:** `model_output`, `document`, and `webpage` are rejected both in `recognize_intent()` and in `validate_intent()` (defense in depth).
- **Spoken approval & cancel:** `"Jarvis, switch off"` returns `requires_confirmation=True`; `"Yes, confirm"` / `"Go ahead"` approves pending confirmation; `"Cancel"` / `"Never mind"` discards it.

## Bugs Found & Fixed During Phase 06 Testing
1. `_OPEN_PHRASE` had a trailing space inside `(?:use |open |launch )?`, preventing `"I'd like to use Chrome"` from matching before `\s+`.
2. `_NEGATION` matched bare `skip` and `never`, misclassifying `"Skip opening"` and `"Never mind"` as negated.
3. `_CORRECTION_SHORT` did not accept bare action corrections like `"Actually, close it"`.
4. `ConversationContext.record()` omitted `"correction"`, so a second follow-up correction (`"Open Chrome"` → `"Sorry, I meant Edge"` → `"Actually, close it"`) still targeted `Chrome` instead of `Edge`.

## Test Results & Accuracy Measurement

### Text-Parsing Intent Accuracy (Deterministic Suite)
- **[tests/test_intent.py](../tests/test_intent.py)**: **8 / 8 test methods passed in `26 ms`**, including:
  - **136-case intent corpus:** **136 / 136 exact matches (`100.0%` text-parsing accuracy)** across open/conversational/Indian English (24), close/focus/window controls (16), batch commands (6), searches (10), camera/Halo Desk (10), voice/lifecycle (12), media (8), system info (10), incomplete/ambiguous/unsafe (12), negation (10), meta-questions (8), unrelated questions (6), and approvals/cancels (4).
  - Exact search symbol/casing preservation (`"C++ & RLC circuits #2"`).
  - Multi-turn corrections (app replacement, action replacement with confirmation, search query replacement).
  - Untrusted-source firewall (`model_output`, `document`, `webpage`, forged `StructuredIntent`).
  - Pending confirmation & cancel.
  - Strict Pydantic rejection of extra `shell` field and unlisted executable (`powershell.exe`).
  - Mocked local-model fallback accepting valid `Calculator` intent and rejecting unlisted `cmd.exe`.

> **Important distinction:** `136 / 136 (100%)` measures **text-parsing accuracy on the curated test corpus**, *not* real-world microphone / Indian English speech recognition accuracy. Live speech recognition still depends on Parakeet/Whisper transcription quality, room acoustics, and microphone hardware.

### Regression Verification
- `npm.cmd run build`: **PASS** (`612 ms`)
- `npm.cmd test`: **PASS** (`37 / 37`)
- Electron `VOICE` smoke (`JARVIS_VOICE_ONLY=1`, simulated devices): **PASS** (`VOICE_EXIT=0` — date `Monday, December 28, 2026.`, local Qwen3 **`1,810 ms` text / `3,039 ms` speech began**)
- Electron `HALO` smoke (`JARVIS_HALO_ONLY=1`, simulated devices): **PASS** (`HALO_EXIT=0` — WhatsApp preview **`331 ms` text / `372 ms` speech began**, stop interruption **`331 ms`**)

## Remaining Limitations
- The optional local-model fallback (`recognize_intent_with_model()`) is implemented and unit-tested with mocked HTTP responses, but is not yet invoked automatically on every unrecognized question to avoid adding latency to normal Qwen3 Q&A.
- `ConversationContext` lives in-memory inside `backend/server.py` (single local user session) and resets on backend restart.
- Natural **spoken** end-to-end validation of the new conversational variations and corrections with your real microphone and Indian English accent has not been performed yet.
- Renderer-side `src/tasks.ts` (email/WhatsApp drafts) and `src/desk-commands.ts` remain active ahead of `/voice/command`; unifying them behind `/voice/intent` is a clean follow-up once Codex reviews Phase 05 and this Phase 06 foundation.
