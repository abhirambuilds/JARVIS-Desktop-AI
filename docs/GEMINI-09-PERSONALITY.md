# Phase 06 — Assistant Personality, Voice Polish & Interruption (`GEMINI-09-PERSONALITY`)

> Maintained the exact two existing assistants (`JARVIS` / `am_onyx` and `FRIDAY` / `bf_isabella`) with original personalities (no cloned actors or movie dialogue), preserved the cinematic Earth animation/audio and all safety confirmations, added zero new dependencies or Phase 07+ features, and made no commits or pushes.

## Changes Made

- **[src/personality.ts](../src/personality.ts)** (new)
  - `PERSONALITIES`: distinct original configurations for `jarvis` (male, calm, confident, authoritative, concise, technically sharp, base speed `0.95`) and `friday` (female, clear, intelligent, friendly, efficient, slightly more conversational, base speed `1.00`).
  - `timeGreeting()`: natural greetings based on the actual Windows clock (`Good morning` / `Good afternoon` / `Good evening` / `Working late`). `formalAddress` defaults to `false` (no repetitive `"Sir"`).
  - `AcknowledgementPicker`: rotates short, varied, non-repeating acknowledgements per agent and action (`open`, `close`, `focus`, `minimize`, `maximize`, `restore`, `search`, `media`, `cancel`, `sleep`) only when supported by the actual action outcome.
  - `formatForSpeech()`: converts engineering units, symbols, abbreviations, and markdown (`dV/dt`, `10 μF`, `10 mA`, `4.7 kΩ`, `2.4 GHz`, `25°C`, `C++`, `VS Code`, `PDF`, `CPU`, `GPU`, `RAM`, `=`, `≈`, `≤`, `≥`, `×`, backticks, asterisks) into natural spoken text **without** modifying what is shown on screen. Uses `(?![a-zA-Z])` / no trailing `\b` after non-ASCII `Ω` so JavaScript regex matches reliably.
  - `conversationCommand()`: supports `"Speak slower"`, `"Speak faster"`, `"Back to normal speed"`, `"Keep it short"`, `"Explain in detail"`, `"Normal detail"`, `"Switch to Friday"`, `"Switch to Jarvis"`, `"Repeat that"`, `"Don't call me sir"`, and `"Call me sir"`.
- **[backend/voice.py](../backend/voice.py)**
  - Added `speed_scale` (`0.75–1.35`, applied to each voice's base speed and clamped `0.70–1.45`).
  - Expanded non-sensitive `CUES` cache with varied acknowledgements, preference confirmations, and time greetings; disk cache is strictly used only at default `speed_scale == 1.0` so custom speeds render accurately and no sensitive data is cached.
- **[backend/server.py](../backend/server.py)**
  - Added optional `speed` (`0.75–1.35`) to `POST /voice/speak`.
  - Added `"that s enough"` / `"thats enough"` to `_STOP_PHRASES` for fast Parakeet interruption detection.
- **[src/voice-gate.ts](../src/voice-gate.ts)**
  - Extended `stopCommand()` to recognize `"That's enough"` alongside `"Jarvis stop"`, `"Friday stop"`, `"Stop speaking"`, and `"Be quiet"`.
- **[src/voice.ts](../src/voice.ts) & [src/voice-panel.tsx](../src/voice-panel.tsx)**
  - Wired `AcknowledgementPicker`, `SpeechPreferences`, `formatForSpeech()`, `speed` parameter, `timeGreeting()`, `conversationCommand()`, and `lastReply` (including streamed Qwen3 answers for `"Repeat that"`).
  - Added verbosity hints (`short` / `detailed`) strictly for local Qwen3 responses (never affecting safety confirmations).
  - Added subtle `interrupted` state flash (`1.2 s`) and `'Waiting for approval'` status label in `VoicePanel` (preserving Normal & Halo Desk modes).
  - Tightened `speechStream()` chunking to prefer natural sentence/clause boundaries (`14–88` chars) or `7–9` words avoiding dangling stop words.
- **[tests/personality.test.mjs](../tests/personality.test.mjs)** (new)
  - Verifies both personalities, time-of-day greetings, `"Sir"` preference, non-repeating acknowledgements, engineering/markdown speech formatting, preference/switch commands (and confirming they cannot bypass `ApprovalEngine`), and natural interruption phrases.

## Measured Agent Comparison (Local Kokoro v1.0, Warm Engine)

Phrase rendered: `"Calculator is ready."` (uncached) and `"Opening Calculator."` (cached, `speed=1.00`):

| Agent | Speed Scale | Render Latency | Audio Duration | Size (bytes) |
| --- | ---: | ---: | ---: | ---: |
| `jarvis` (`am_onyx`, base `0.95`) | `0.85` | `452.7 ms` | `2.65 s` | `127,296` |
| `jarvis` (`am_onyx`, base `0.95`) | `1.00` | **`369.3 ms`** | `2.20 s` | `105,820` |
| `jarvis` (`am_onyx`, base `0.95`) | `1.18` | **`308.0 ms`** | `1.97 s` | `94,558` |
| `jarvis` cached cue | `1.00` | **`9.31 ms`** | — | `111,156` |
| `friday` (`bf_isabella`, base `1.00`) | `0.85` | `529.8 ms` | `1.93 s` | `92,470` |
| `friday` (`bf_isabella`, base `1.00`) | `1.00` | **`355.6 ms`** | `1.83 s` | `88,094` |
| `friday` (`bf_isabella`, base `1.00`) | `1.18` | **`312.2 ms`** | `1.63 s` | `78,340` |
| `friday` cached cue | `1.00` | **`6.96 ms`** | — | `89,652` |

Both agents render at virtually identical speed (~`356–369 ms` uncached, ~`7–9 ms` cached), with `jarvis` slightly slower/deeper in cadence (`2.20 s` vs `1.83 s` at `1.00×`).

## Test & Smoke Results
- `npm.cmd run build` (`tsc --noEmit && vite build`): **PASS** (`515 ms`)
- `npm.cmd test`: **46 / 46 passed** (`204 ms`, incl. all 5 new `tests/personality.test.mjs` tests)
- Electron `VOICE` smoke (`JARVIS_VOICE_ONLY=1`): **PASS** (`VOICE_EXIT=0` — date `Monday, December 28, 2026.`, local Qwen3 **`1,867 ms` text / `3,048 ms` speech began**)
- Electron `HALO` smoke (`JARVIS_HALO_ONLY=1`): **PASS** (`HALO_EXIT=0` — WhatsApp preview **`339 ms` text / `389 ms` speech began**, stop interruption **`339 ms`**)

## Limitations
- Speech preferences (`speedScale`, `verbosity`, `formalAddress`) reset on app restart (in-memory only; long-term preference persistence belongs to Phase 13).
- `VOICE` live Qwen3 first-speech latency (`3,048 ms`) remains bounded by local Qwen3 token generation (~`1.8 s`) plus waiting for a natural opening phrase plus Kokoro synthesis (~`360 ms`).
- Real-speaker listening evaluation of pronunciation, prosody, and subtle `master_ai_voice` warmth/electronic balance requires interactive testing on your laptop speakers/headphones.
- Python `unittest` suite was not re-run after this UI/TS-focused pass (only `backend/voice.py` and `backend/server.py` had small backward-compatible additions verified via the live Electron smoke runs and `bench_voices.py`).
