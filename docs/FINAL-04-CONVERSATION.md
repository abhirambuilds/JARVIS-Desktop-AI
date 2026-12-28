# FINAL-04 · Phase 06 Natural Conversation & Spoken Approval

## Changes Applied

1. **`src/approval.ts` — Fixed transcript replay-eviction bug**: Replaced the `Set` that called `.clear()` beyond 256 entries (which allowed immediate replay of earlier transcript IDs during a burst) with a bounded FIFO `Map<string, number>` storing expiry timestamps up to 4,096 entries, matching `backend/approval.py`.
2. **`src/personality.ts` & `backend/intent.py` — Missing follow-up phrases**: Added `"make it shorter"` and `"explain more simply"` to `conversationCommand()` (frontend) and `"make it shorter"` / `"explain more simply"` to `_FOLLOWUP_PATTERNS` (`"simplify"`, backend).
3. **Prior Assignment 1 & 6 fixes preserved**:
   - `src/tasks.ts` handles bare corrections (`change the recipient`, `change the message`, `update the subject`, empty trailing `to`/`with`) by invalidating the previous review, blocking stale `yes` replies, validating replacements, and re-issuing review only when valid.
   - `src/voice.ts` responds `"Nothing is waiting to read back."` when no approval is pending, enforces backend-issued tickets via `/voice/review` and `/voice/decision`, and preserves Codex's multi-chunk spoken readback implementation.
4. **Phase 06 journey suite — `tests/conversation-journeys.test.mjs`**: Added 42 realistic mocked multi-turn journeys covering both JARVIS and FRIDAY personalities, varied non-repeating acknowledgements, Gmail/WhatsApp/ChatGPT/Claude drafts, bare corrections, readbacks, malformed retries, and all 9 approval invalidation triggers:
   - Correction
   - Cancellation
   - Expiry
   - Unrelated conversation
   - Assistant switch
   - Preview-mode change
   - Stop command
   - Duplicate recognition (including > 256-entry FIFO burst)
   - Concurrent confirmations (plus competing drafts and all 5 untrusted sources)

## Verification Results

- `node --test tests/conversation-journeys.test.mjs tests/approval.test.mjs tests/personality.test.mjs tests/task-followups.test.mjs`: **18 / 18 passed** (`151.57 ms`, `CONVERSATION_JOURNEYS=42`).
- Python `unittest tests.test_approval tests.test_approval_regressions tests.test_session_memory tests.test_journeys tests.test_review_routes -v`: **36 / 36 passed** (`0.276 s`).
- Electron `REVIEW` smoke (run in Assignment 3): **passed** (invalid inline correction blocked, spoken correction re-issued card, single-use mock handoff, duplicate rejection, Halo cancellation).

## Scope Boundaries

- No Phase 14 real email/WhatsApp sending implemented; existing draft handoffs remain manual in destination apps.
- No authorization is ever accepted from `model_output`, `document`, `webpage`, `assistant_speech`, `background_media`, or gestures.
