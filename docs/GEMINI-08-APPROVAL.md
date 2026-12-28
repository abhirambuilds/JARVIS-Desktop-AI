# Phase 06 — Centralized Spoken Confirmation & Approval Engine (`GEMINI-08-APPROVAL`)

> Implemented without operating real personal accounts, without executing destructive actions, without real message sending, without logging sensitive payloads persistently, and without committing or pushing.

## Architecture

Mirrored TypeScript + Python immutable approval engines sharing identical semantics, risk levels, and invariants:

### New Modules
- **[backend/approval.py](../backend/approval.py)**
  - Risk levels: `low` (`open_app`, `read_time`, `show_commands`, `switch_mode`), `review` (`ai_prompt`, `email_draft`, `whatsapp_draft`, `desktop_action`), `sensitive` (`batch_close`, `quit_assistant`, `private_action`).
  - Immutable `PendingApproval` (`frozen=True` Pydantic model, `extra="forbid"`, `strict=True`) containing `id` (UUID4 hex), `action_type`, `target`, `risk`, `parameters`, SHA-256 `payload_hash`, `summary`, `created_at`, `expires_at` (`60 s` default TTL), `status`, and `source`.
  - Thread-safe (`RLock`) `ApprovalEngine` enforcing single-use consumption (`status="consumed"` atomically before returning `authorized_action`), payload-hash verification, replay/duplicate `transcript_id` rejection, stale `heard_at < created_at` rejection, expiry checks, nested-request replacement, untrusted-source blocking (`model_output`, `document`, `webpage`, `assistant_speech`, `background_media`), bare-`"yes"` rejection, ambiguous-reply prompting, and parameter corrections that **invalidate** the prior ID & hash.
- **[src/approval.ts](../src/approval.ts)**
  - Mirror `ApprovalEngine` with `Object.freeze` immutable records, deterministic FNV-1a 64-bit canonical `payloadDigest`, and future-integration interface `ApprovalIntegrationAdapter` (for Gmail, WhatsApp, files, external AI tools, and automation without implementing those later phases).
  - Never writes to `localStorage`, `sessionStorage`, console logs, or disk.
- **[src/approval-card.tsx](../src/approval-card.tsx) & [src/approval.css](../src/approval.css)**
  - Compact cinematic `role="alertdialog"` confirmation card rendered **only** when `pendingApproval` is non-null (zero permanent clutter in Normal mode or Halo Desk).
  - Shows risk badge (`Review required` / `Sensitive action`), target app, summary, parameter details, `Waiting for confirmation`, live countdown (`s`), accessible `Confirm` and `Cancel` buttons, and `Escape` to cancel. Voice confirmation remains the primary interaction.

### Wiring (Preserving Existing Draft-Only Behavior)
- **[src/voice.ts](../src/voice.ts)** — added `pendingApproval` to `VoiceStatus`, `confirmPending()` / `cancelPending()`, mirrored pending `TaskFlow` handoffs (`Gmail`, `WhatsApp`, `ChatGPT`, `Claude` draft-only) into `ApprovalEngine`, and cleared pending approvals on `mute()`, `sleep()`, `setPreviewActions()`, and `stopCommand()`.
- **[src/reveal.tsx](../src/reveal.tsx)** — renders `<ApprovalCard />` in both Normal mode and Halo Desk.

## Regression Bug Found & Fixed
- `classifyApprovalUtterance` / `classify_decision_phrase` initially stripped trailing sentence punctuation before extracting correction values (`"Change the message to Submitting tomorrow."` became `"Submitting tomorrow"`). Updated both to strip trailing punctuation only when matching approve/reject keywords, preserving exact message punctuation on corrections.

## Test Results
- `npm.cmd run build` (`tsc --noEmit && vite build`): **PASS**
- `npm.cmd test`: **41 / 41 passed** (including all 4 suites in [tests/approval.test.mjs](../tests/approval.test.mjs))
- Full Python unittest suite (`unittest discover -s tests -v`): **56 / 56 passed** (`12.77 s`, including [tests/test_approval.py](../tests/test_approval.py))
- Final `tests.test_approval` re-run after punctuation fix: **PASS**

*(Covers: risk tiers, frozen immutability, bare `"yes"`, all natural affirmative/rejection phrases, single-use double-approval protection, parameter correction invalidation, untrusted sources, replay/duplicate transcript IDs, stale timestamps, expiry, ambiguity, nested requests, and cancellation.)*

## Identified Risks & Remaining Work
- **Dual renderer/backend state:** `TaskFlow` + `src/approval.ts` currently manage draft-only handoffs in the renderer, while `backend/approval.py` provides the reusable backend gate for future phases; unifying them onto a single backend-issued approval token before enabling real external actions (Gmail/WhatsApp/file automation) is recommended.
- **Acoustic echo during read-back:** While `isSelfEcho()` suppresses echoed assistant read-backs, live testing with real room speakers/Bluetooth headsets is still required to confirm the assistant's own read-back of `"Say yes, confirm or cancel"` never self-approves.
- **Visual card review:** `<ApprovalCard />` compiles cleanly and renders conditionally, but a dedicated interactive Electron smoke fixture driving a multi-turn draft → card → voice confirm/cancel cycle in both Normal mode and Halo Desk is a worthwhile follow-up.
