# Phase 15 · Delegate work to other AI tools

**Status:** Implemented and verified against isolated workspace, rollback, runner, and loopback preview tests (no live third-party provider round trip claimed).

## Summary of implemented behavior

- **15.01 Provider registry (`backend/delegation.py`, `backend/server.py`):** Exposes `/delegation/providers` listing `ChatGPT`, `Claude` (visible browser composer, `manualPasteOnly: true`), and `LocalQwen` (`localOnly: true`).
- **15.02–15.04 Literal prompt handoffs without URL leaks (`DelegationManager`):** Preserves code fences and newlines verbatim, supports `"use the same prompt"` and explicit `shorten`, redacts secret lines inside attached excerpts, **never places prompts in URL query strings**, and tracks distinct states (`prepared`, `entered`, `submitted`, `awaiting-response`, `complete`, `unknown`, `cancelled`).
- **15.05 Untrusted response import:** Binds `conversation_id`, rejects stale answers from mismatched conversations, and marks imported proposals `response_untrusted = True`.
- **15.06 Isolated workspace (`SafeProjectWorkspace`):** Enforces path-escape rejection, Unix symlink blocking in ZIP archives, 1 MiB/file & 20 MiB total caps, zero overwrite of existing files, file tree, and unified diffs.
- **15.07 Approval-bound patch sets & rollback:** Per-file accept/reject, SHA-256 pre-apply conflict detection, snapshot creation, and exact rollback (leaving originals untouched on reject or conflict).
- **15.08 Explicit test runner (`run_explicit_check`):** Allowlists `python` and `node` only, `shell=False`, minimal env, timeout, and bounded stdout/stderr.
- **15.09 Loopback preview & synthetic expense tracker (`LocalPreviewServer`, `SYNTHETIC_EXPENSE_TRACKER`):** Serves isolated project files on `127.0.0.1` random port with health check and guaranteed shutdown; verifies add, total, edit, and remove expense operations via `node`.
- **15.10 Fault & security suite (`tests/test_phase15_delegation.py`):** Covers unavailable provider, destination mismatch, zip-slip, symlink zip entry, oversized file, rejected patch, conflict detection, rollback, non-allowlisted executable block, failing exit code, and loopback preview health check.

## Dependencies

No new npm or Python dependencies added.

## Owner quick test

1. Say **“Ask ChatGPT to build a basic expense tracker”** to verify the review card shows the exact prompt and destination before opening the browser composer.
2. No prompt text is placed in URL query strings; complete submission manually in the visible window.

### Independent follow-up · 15

Approved prompts replace the clipboard, open a fixed provider URL and require manual paste and submission. Clipboard history may retain a copy. Capsule now displays the reviewed fields. Workspace tests check unreviewed additions, altered content and rollback conflicts. Only trusted development fixtures can use the subprocess helper. Live account detection, provider response import in the UI, attachments and an interactive patch editor remain outstanding.
