# Phase 18 · Complete tasks across apps and recover

**Status:** Implemented and verified with isolated end-to-end workflows and fault injection; live multi-app UI runs remain owner tests.

## Summary of implemented behavior

- **18.01 Typed cross-app plans (`src/orchestrator.ts`):** `ExecutionPlan` & `PlanStep` enforce explicit dependencies (`dependsOn`), owner agent (`jarvis`/`friday`), per-step timeouts, independent `verify()` checks, and evidence recording.
- **18.02 Context resolver (`ContextResolver`):** Resolves `"this"`, `"it"`, `"same thing"`, `"previous answer"`, and `"that file"`, flagging ambiguity whenever multiple matching targets exist.
- **18.03 Bounded safe retries & distinct states:** Retries once only on `safeRead: true` steps; side-effect steps never auto-retry. Distinguishes `pending`, `running`, `waiting`, `verified`, `failed`, `cancelled`, `blocked`, and `unknown` (returned when `run()` succeeds but independent `verify()` fails).
- **18.04 Redacted checkpoint journal:** `checkpoint()` strips `token`, `approval`, `secret`, and `password` fields; `restoreCheckpoint()` rejects expired journals and preserves `completedExternal` so completed external actions never duplicate across restart.
- **18.05–18.06 Stop, takeover, stale callback drop & local undo:** `generation` counter rejects superseded callbacks immediately; `undoLastLocal()` executes reversible local snapshots and explicitly refuses to claim external sends can be undone.
- **18.07 Unified redacted timeline:** `whatHappened()`, `whatNext()`, and `clearHistory()` redact token-like strings defensively.
- **18.08–18.10 Three workflows & fault injection (`tests/phase18.test.mjs`):** Verifies Coding demo (rejected patch leaves files untouched, email requires fresh independent approval), Study workflow (transient safe-read retry, optional skip, checkpoint restore), and duplicate-event/external-undo/verification-failure boundaries.

## Dependencies

No new npm or Python dependencies added.
