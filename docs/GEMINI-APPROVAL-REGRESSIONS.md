# Phase 06 · Approval Abuse Regressions Report

> Codex replaced the all-at-once replay cache clear with expiry of individual entries. The 257-event burst test now requires duplicate recognition to be rejected.

Targeted adversarial regression testing of [approval.py](../backend/approval.py) using a fake action executor and controlled monotonic `FakeClock`, checked against `docs/ROADMAP.md`. No application source files were edited.

## Files Created
- [test_approval_regressions.py](../tests/test_approval_regressions.py)
- [GEMINI-APPROVAL-REGRESSIONS.md](GEMINI-APPROVAL-REGRESSIONS.md)

## Test Result
Command:

```powershell
$env:PYTHONPATH='backend'
& "$env:LOCALAPPDATA\Jarvis\phase01\venv\Scripts\python.exe" -m unittest tests/test_approval_regressions.py -v
```

- **7 / 7 PASS** (`0.013 s`):
  - **Expired approval boundary:** active at `59.99 s`, returns `expired` at exact `60.00 s` boundary, `0` fake actions executed, subsequent replay with expired ID returns `no_pending`.
  - **Replay & double confirmation:** second `"yes, confirm"` on same draft returns `no_pending`; replaying `transcript_id="utt-1"` on a brand-new draft returns `replayed`; transcript timestamped before `created_at` returns `replayed`. Fake executor ran **exactly once**.
  - **Competing drafts:** creating Draft B replaces Draft A cleanly; confirming with `expected_id=A.id` returns `invalidated` while leaving Draft B intact; confirming Draft B executes **only** B.
  - **Corrections after review:** recipient/subject/body corrections rotate both `id` and `payload_hash`; pre-correction ID returns `invalidated` and executes `0` actions.
  - **Cancellation phrases:** all 8 tested phrases (`cancel`, `never mind`, `stop`, `don't do it`, `abort`, `forget it`, `discard`, `no`) return `rejected`, followed by `"yes, confirm"` returning `no_pending` (`0` actions).
  - **Concurrent double confirmation race:** two threads confirming the same draft concurrently yielded **exactly 1** `approved` outcome and **1** fake execution.
  - **Immutability & untrusted sources:** bare `"yes"` returns `no_pending`; all 5 untrusted sources (`model_output`, `document`, `webpage`, `assistant_speech`, `background_media`) raise `ValueError` on `request()` and return `untrusted_source` on `respond()`; mutating a frozen `PendingApproval` raises `ValidationError`; forced tampering via `object.__setattr__` fails `compute_payload_hash()` verification.

## Real Gap Found (Not Patched Here)
1. **Transcript replay cache wipes completely at `> 256` entries (`backend/approval.py:274`):**
   - Code: `if len(self._seen_transcripts) > 256: self._seen_transcripts.clear()`
   - Reproduced directly with `FakeClock` (confirmed output: **`AFTER_EVICT=approved`**): after submitting `257` distinct `transcript_id`s, replaying the earlier seen `transcript_id="dup-seed"` was no longer blocked as `replayed` and returned **`approved`**.
   - Blast radius: single-use consumption (`_consumed_ids`, clearing `_pending`) still prevents executing the *same* approval ID twice (verified in the test: the follow-up returned `no_pending`). However, if a *new* draft becomes pending with a matching or newer timestamp after cache eviction, the old `transcript_id` would not be caught by `_seen_transcripts`.
   - Suggested fix for Codex review: replace `set` + `.clear()` with a bounded FIFO/LRU structure (`collections.OrderedDict` or `deque` + `set` keeping the most recent `256`–`512` IDs without wiping active entries).

## Remaining Gaps / Manual Checks
- `src/approval.ts` (TypeScript client mirror) was not separately exercised by this Python suite; mirror the same cache-eviction check on `src/approval.ts` during Codex review.
- Voice-level timing (real ASR lag delivering an older spoken `"yes"` right after a new draft appears) needs end-to-end audio testing.
