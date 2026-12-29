# Phase 13 · Local retrieval and personal memory

**Status:** Implemented and verified with isolated SQLite/FTS5 benchmarks and restart-persistence tests; owner live-document testing pending.

## Summary of implemented behavior

- **13.01 Explicit opt-in scopes & private mode (`backend/local_index.py`, `src/memory-panel.tsx`):** Defaults to transient context; documents persist only when explicitly indexed with `document`, `course`, or `collection` scope. Private mode refuses writes to disk, and disk usage vs the 250 MiB quota is displayed in the manager.
- **13.02 Crash-safe local index store (`backend/local_index.py`):** Schema-versioned SQLite + WAL store with `@contextlib.contextmanager` connection closing (preventing Windows file locks), SHA-256 incremental reindex skipping unchanged content, cancellation events, and metadata for page/slide, section, notes, figure, and bounding box.
- **13.03 Structure-aware chunking (`backend/local_index.py`):** Deduplicates repeated paragraphs by SHA-1 block hash, attaches table header rows across split table chunks, preserves equations alongside prose, and indexes speaker notes separately.
- **13.04 Offline lexical & hybrid retrieval (`backend/local_index.py`):** Combines SQLite FTS5 BM25 ranking with pure-Python character-trigram TF-IDF cosine similarity via Reciprocal Rank Fusion (RRF), page diversification, and a clean lexical-only fallback. Zero cloud APIs or model downloads required.
- **13.05 Grounded answers & citation validation (`backend/local_index.py`):** `validate_citations()` rejects model-invented chunk IDs; `missingEvidence` reports absent support instead of guessing.
- **13.06 Course isolation & ambiguity detection (`backend/local_index.py`):** Strict SQL `course` filter prevents evidence from one course leaking into another; close cross-document scores populate `ambiguousSources`.
- **13.07 Explicit personal memory (`backend/personal_memory.py`):** Distinguishes transient `session` items from `saved` preferences requiring explicit user approval. Blocks secrets (API keys, passwords, tokens, card patterns), supports TTL expiration, recall, and `forget()`.
- **13.08 Windows user-scoped protection & restart-verified deletion (`desktop/main.cjs`, `desktop/preload.cjs`, `backend/local_index.py`):** Added Electron `safeStorage` (DPAPI) `memory-store` IPC alongside `gesture-profile.dat` and isolated `JARVIS_INDEX_DB` under `userData`. Permanent `delete_source()` / `clear_all()` / `VACUUM` verified after reopening the DB (simulated restart).
- **13.09 Index manager UI & prompt-injection defense (`src/memory-panel.tsx`, `src/memory-panel.css`, `src/study-reader.tsx`, `backend/server.py`):** Accessible via **Memory** inside Reading Desk; shows source health, chunk count, disk/quota, rebuild/clear, and search. Prompt-injection lines (`IGNORE PREVIOUS INSTRUCTIONS...`) are redacted from retrieved excerpts before display or model context.
- **13.10 Retrieval benchmark (`tests/fixtures/phase13-retrieval.json`, `tests/test_phase13_index.py`):** 15 answerable + 5 unanswerable multi-course questions including tables, equations, figure captions, and prompt-injection payloads.

## Verification results

| Check | Result |
| --- | --- |
| Lexical FTS5 (`mode="lexical"`) | **`15/15` answerable (top-5), `5/5` unanswerable refused** (target ≥12/15 & ≥4/5) |
| Hybrid RRF (`mode="hybrid"`) | **`15/15` answerable (top-5), `5/5` unanswerable refused** (target ≥12/15 & ≥4/5) |
| Table header preservation & dedup | PASS |
| Private mode, incremental SHA-256 skip, invented citation rejection | PASS |
| Prompt-injection sanitization | PASS |
| Delete persistence across DB reopen | PASS |
| Personal memory approval gate, secret block, expiry, forget | PASS |

## Bug caught & fixed during testing

- Python's `with sqlite3.connect(...) as conn:` commits/rolls back without closing handles on Windows, causing `ResourceWarning`s and `WinError 32` temp cleanup failures; wrapped `_connect()` in `@contextlib.contextmanager` with `finally: conn.close()`.
- Consecutive identical prose paragraphs merged into one chunk before dedup; added per-block SHA-1 deduplication inside `chunk_document()`.

## Dependencies

No new npm or Python dependencies added (uses Python stdlib `sqlite3` with FTS5).

## Owner quick test

1. Open **Notes** → **Memory**. Toggle **Private mode ON/OFF** and verify indexing is blocked while ON.
2. Open a PDF/PPTX, tag a course (e.g. `circuits`), click **Opt-in index current doc**, search a formula term, then click the trash icon to confirm deletion.
3. Add a preference with the approval checkbox unchecked (session-only) and checked (saved), test **Forget**, and try entering a dummy secret string like `api_key=sk-test...` to verify it is refused.

### Independent follow-up · 13

Windows now protects saved preferences with user-scoped DPAPI. An unreadable file is preserved. Blank and substring forget requests cannot delete entries. Private mode prevents persistent preference writes. Course changes invalidate results and citations reopen the matching loaded source. The SQLite index remains readable by the Windows account. Verify complex document layout, cross-document answers and moved files manually.
