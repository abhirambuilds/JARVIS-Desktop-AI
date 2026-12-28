# Phase 06 — Short-Term Conversational Context & Follow-Ups (`GEMINI-07-CONTEXT`)

> Continued Phase 06 cleanly without modifying Phase 05 behavior, without permanent personal memory (Phase 13), without cloud context sharing, without desktop screen reading or real messaging, and without committing or pushing.

## Implementation

### New Module: [backend/session_memory.py](../backend/session_memory.py)
- Thread-safe (`threading.RLock`), strictly in-memory `SessionMemory` manager (zero disk persistence).
- **Tracked state:** bounded `turns` (`MAX_TURNS = 8`), `recent_actions` (`MAX_ACTIONS = 8`), `open_app_history` (`MAX_OPEN_APPS = 6`), `last_confirmed_app`, `last_requested_app`, `last_search_topic`, `last_search_destination`, `previous_question`, `previous_response`, `pending_clarification`, `pending_approval`, `speaker` (`"jarvis" | "friday"`), and `workspace_mode` (`"normal" | "halo" | "standby"`).
- **Independent expiration TTLs:** general conversational context expires after **`180 s`**; `pending_approval` expires tighter after **`60 s`** so stale approvals can never execute.
- **Attempted vs verified outcome separation:** `ActionRecord.status` distinguishes `"attempted"`, `"succeeded"`, `"preview"`, `"failed"`, and `"cancelled"`. Only `"succeeded"` and `"preview"` promote `last_confirmed_app` or `open_app_history`; failed/ambiguous actions keep `last_requested_app` distinct and force clarification on `"it"`/`"that"` instead of guessing.
- **Agent isolation on switch:** `set_speaker()` switches intentionally between `jarvis` and `friday` while dropping any pending approval from the previous agent.
- **Bounded local-only prompt builder:** `build_local_prompt_context()` caps injected context at **`MAX_CONTEXT_CHARS = 900`** and is used exclusively for local Qwen3 follow-ups (never read by cloud/Groq routing).

### Updated Modules
- **[backend/intent.py](../backend/intent.py)**
  - Added `"memory_control"` to `IntentType`.
  - Wrapped `SessionMemory` inside `ConversationContext` (backwards-compatible with Phase 06 tests).
  - **Pronoun & ordinal resolution:** resolves `"it"`, `"that"`, `"this"`, `"the first one"`, `"the previous one"`, `"bring it back"` (restore), `"do it again"` (replays safe non-destructive actions only — never replays `close`/`quit`), and `"go back"` (focuses prior confirmed app or exits Halo Desk). Clarifies safely whenever history is missing, expired, or follows a failed action.
  - **Cross-destination search follow-up:** `"Search the same thing on YouTube"` / `"Search that on Google"` reuses `last_search_topic`.
  - **Educational follow-ups:** `"Explain it more simply"`, `"Explain that again"`, `"Give me an example"`, `"What about a numerical problem?"`, and `"Continue"` return `intent_type="question"` with a bounded `contextPrompt` built from recent local Q&A.
  - **Memory commands:** `"Forget that"`, `"Clear conversation"` / `"Start over"`, `"What were we talking about?"`, and `"Repeat your answer"` (instant local reply, zero LLM call).
  - Recorded **actual** execution outcomes (`succeeded` / `preview` / `failed` / `cancelled` / `attempted`) in `execute_intent()`.
- **[backend/server.py](../backend/server.py)**
  - Added `POST /voice/session` (local token + origin required) supporting `reset`, `record_qa`, `set_state`, and `status`.
  - Cleared `session_memory` completely (`preserve_identity=False`) inside `POST /shutdown`.
- **[src/voice.ts](../src/voice.ts)**
  - Calls `POST /voice/session` `{action: "reset"}` on `mute()`.
  - Calls `{action: "set_state", speaker}` on `setSpeaker()`.
  - Calls `{action: "record_qa", ...}` only after a local Qwen3 response **completes without abort/cancellation**.
  - Passes `action.contextPrompt` (when returned by `/voice/command`) to `localRequest(...)` (strictly `mode: "local", offline: true`).

### New Tests: [tests/test_session_memory.py](../tests/test_session_memory.py)
12 unit & multi-turn integration test methods covering:
- **Example 1:** `"Open Calculator"` → `"Minimize it"` → `"Bring it back"` → `"Close it"`
- **Example 2:** `"Search Google for electric vehicles"` → `"Search the same thing on YouTube"`
- **Example 3:** `"Explain Ohm's law."` → `"Explain it more simply"` / `"Explain that again"` / `"Give me an example"` / `"What about a numerical problem?"` / `"Continue"` / `"Repeat your answer"`
- **Example 4:** `"Open Chrome"` → `"Open Calculator"` → `"Close the first one"` (plus clarification when only 1 app is open)
- Failed action never promoted to `last_confirmed_app` and causes `"it"` to clarify
- `"Go back"` (app focus & Halo Desk fallback) and `"Do it again"` (skips destructive `close`)
- `"Forget that"`, `"Clear conversation"`, `"What were we talking about?"`
- `60 s` approval TTL vs `180 s` general context TTL via injected `FakeClock`
- Agent switch dropping pending approval while preserving speaker identity
- Cancellation clearing pending approval
- Bounded history (`MAX_TURNS`, `MAX_ACTIONS`, `MAX_CONTEXT_CHARS`) and 6-thread concurrency stress check

## Verification Results
- `npm.cmd run build` (`tsc --noEmit && vite build`): **PASS** (`1.11 s`)
- `npm.cmd test`: **PASS** (`37 / 37`, `375 ms`)
- Full Python unittest suite (`unittest discover -s tests -v`): **PASS** (`52 / 52`, `15.83 s`, including all 12 new `test_session_memory.py` tests, all 8 `test_intent.py` tests / `136` corpus cases, and 22 Kokoro end-to-end subtests)

## Remaining Limitations
- Context lives in memory only for the running backend session (intentional; persistent personal memory belongs to Phase 13).
- `"Close it"` in `session_memory` resolves cleanly when an app is confirmed in `last_confirmed_app`; actual window existence is still validated at execution time by `windows_control.py` (graceful `WM_CLOSE`, multi-window ambiguity prompt).
- Multi-turn spoken voice testing of `"Explain it more simply"` → `"Give me an example"` → `"What about a numerical problem?"` against live Qwen3 and a real microphone remains to be checked interactively.
- `workspace_mode` in `SessionMemory` is exposed via `POST /voice/session` (`set_state`), but renderer `src/reveal.tsx` does not yet push `halo`/`normal`/`standby` transitions automatically on every mode change.
