# JARVIS · Antigravity Execution Progress (Phases 11–20)

- **Repository**: `https://github.com/abhirambuilds/JARVIS-Desktop-AI.git`
- **Branch**: `main`
- **Starting commit**: `e29369f`
- **Status values**: `pending`, `working`, `verified`, `blocked`, `owner test`
- Independent follow-up through Phase 20. See [the independent review](ANTIGRAVITY-FINAL-HANDOFF.md) for the follow-up commits, current test results and unfinished items. Earlier evidence is historical. See the audit notes below for current limitations.

| ID | Phase | Task Summary | Status | Evidence | Commit |
| --- | --- | --- | --- | --- | --- |
| 11.01 | 11 | Shared document session with stable source IDs, revision, page/slide, selection bounds, reading position | verified | `src/doc-session.ts`, `tests/phase11.test.mjs` (same-name disambiguation) | 2eae7ee |
| 11.02 | 11 | Native file picker with opaque grants, signature checks, limits, read-only access | verified | `backend/doc_store.py`, `desktop/main.cjs`, `tests/test_phase11_docs.py` | 2eae7ee |
| 11.03 | 11 | Local PDF renderer with packaged worker, selectable text, thumbnails, zoom, fit, rotation, search | verified | `src/pdf-viewer.tsx`, `scripts/prepare_pdf.cjs`, `npm run build` (pdfjs-dist@6.5.438) | 2eae7ee |
| 11.04 | 11 | PPTX parser for slide order, headings, shapes, runs, tables, images, speaker notes | verified | `backend/pptx_reader.py`, `tests/test_phase11_docs.py` | 2eae7ee |
| 11.05 | 11 | Local fidelity fallback for complex slides & legacy PPT guidance | owner test | `backend/doc_convert.py` (LibreOffice absent; explicit export guidance) | 2eae7ee |
| 11.06 | 11 | OCR/vision integration for image-only pages & diagrams + symbol correction | owner test | `src/study-reader.tsx`, `src/study-checks.ts`, `UNCERTAIN=4/4` | 2eae7ee |
| 11.07 | 11 | Side-by-side reader & tutor, resizable divider, context, bookmarks, undo selection, citations | owner test | `src/study-reader.tsx`, `src/study-reader.css`, `tmp/reader-smoke.png` | 2eae7ee |
| 11.08 | 11 | Voice navigation for reader & duplicate expression disambiguation | verified | `src/doc-voice.ts`, `tests/phase11.test.mjs` | 2eae7ee |
| 11.09 | 11 | Normal/Halo/Capsule entry points, gesture scrolling, per-doc history, resource release | owner test | `src/reveal.tsx`, `src/capsule.tsx`, `JARVIS_READER_ONLY=1` smoke pass | 2eae7ee |
| 11.10 | 11 | 20 labeled selection fixtures (≥18/20 + uncertainty), Phase 11 closeout & push | verified | `PHASE11_SELECTIONS=20/20 UNCERTAIN=4/4`, 132 Node / 108 Python / 20 OCR | 2eae7ee |
| 12.01 | 12 | Typed tutoring request bound to evidence, course, topic, attempt, question | verified | `src/tutor-model.ts`, `tests/phase12.test.mjs` | 4dbe117 |
| 12.02 | 12 | Connect local tutor to reader & live note; hint/explain/derive/solve/check/simpler/shorter/repeat/similar | verified | `src/tutor-panel.tsx`, `src/study-reader.tsx`, `src/live-study-note.tsx` | 4dbe117 |
| 12.03 | 12 | Constrained arithmetic/algebra, dimensional analysis, SI prefixes, tolerances | verified | `src/engineering-math.ts`, `tests/phase12.test.mjs` | 4dbe117 |
| 12.04 | 12 | Worked-problem view with givens, unknowns, assumptions, substitutions, checked claims | verified | `src/tutor-panel.tsx`, `src/tutor-model.ts` | 4dbe117 |
| 12.05 | 12 | Practice sets across circuits, calculus, mechanics, thermo, eng math, programming | verified | `src/practice-bank.ts` (6 topics), `tests/phase12.test.mjs` | 4dbe117 |
| 12.06 | 12 | Chapter summaries, printable formula sheets, flashcards, viva questions with citations | verified | `src/practice-bank.ts`, `src/tutor-panel.tsx` (edit/delete/export) | 4dbe117 |
| 12.07 | 12 | Timed exams with autosave, pause, resume, submit review, scoring breakdown | owner test | `src/practice-bank.ts` (`ExamSession`), `tests/phase12.test.mjs` | 4dbe117 |
| 12.08 | 12 | Revision planner with spaced repetition, mistake review, rescheduling, focus sessions | owner test | `src/practice-bank.ts` (`RevisionPlanner`), Mission Control focus link | 4dbe117 |
| 12.09 | 12 | Capacitor demo from STUDY-PLAN.md (DC, 10 μF 5→7 V/2 ms = 10 mA, missing Δt, OCR fix) | verified | `CAPACITOR_DEMO_SCENARIOS`, `tests/phase12.test.mjs` | 4dbe117 |
| 12.10 | 12 | 20 held-out numericals (≥18/20) + 5 incomplete cases, Phase 12 closeout & push | owner test | `eval_phase12_tutor.py`: Run 2 `19/20, 0/5`; Run 3 `16/20, 5/5`; Run 5 `14/20, 5/5` (4B tradeoff documented) | 4dbe117 |
| 13.01 | 13 | Opt-in scopes (selection/doc/course/collection/prefs), private mode, quota, inventory | owner test | `backend/local_index.py`, `src/memory-panel.tsx` | be9fa60 |
| 13.02 | 13 | Local index store with schema versions, migrations, crash-safe updates, fingerprints | verified | SQLite WAL + SHA-256 skip + context-managed close | be9fa60 |
| 13.03 | 13 | Structure-aware chunking keeping equations, tables, figure captions together | owner test | `chunk_document()` tested (table header + block dedup) | be9fa60 |
| 13.04 | 13 | Local BM25/FTS + optional vector hybrid retrieval, dedupe, diversify, benchmark | verified | Lexical `15/15, 5/5`, Hybrid `15/15, 5/5` | be9fa60 |
| 13.05 | 13 | Evidence-grounded answers with clickable citations & missing/conflict admission | owner test | `validate_citations()` + `missingEvidence` tests | be9fa60 |
| 13.06 | 13 | Follow-ups, references, doc switches, cross-doc compare, course isolation | owner test | SQL `course` isolation + `ambiguousSources` | be9fa60 |
| 13.07 | 13 | "Remember this", explicit review, preference editor, recall, expiry, "forget this" | verified | `backend/personal_memory.py` tested (secret/approval/TTL) | be9fa60 |
| 13.08 | 13 | User-scoped DPAPI/safeStorage protection, delete & rebuild verified across restart | owner test | `desktop/main.cjs` DPAPI `memory-store` + reopen test | be9fa60 |
| 13.09 | 13 | Index manager UI, moved-file recovery, prompt-injection defense | owner test | `src/memory-panel.tsx`, injection sanitized test | be9fa60 |
| 13.10 | 13 | 15 answerable (≥12/15 top-5) + 5 unanswerable (≥4/5), Phase 13 closeout & push | verified | `15/15` & `5/5` lexical+hybrid; 114/114 Python tests | be9fa60 |
| 14.01 | 14 | Audit approval engine + visible-window adapters for Gmail & WhatsApp (no Gmail API key) | owner test | `backend/messaging.py`, reuses `ApprovalEngine` (`usesApiKey=False`) | 1c7c744 |
| 14.02 | 14 | "Open Gmail"/"Open WhatsApp" read/search/compose/reply/cancel + explicit read-aloud | owner test | `open_service()` + `read_aloud_intent` gate | 1c7c744 |
| 14.03 | 14 | Recipient resolution, local contacts, duplicate names, spelling mode, country codes | owner test | `LocalContactDirectory`, `parse_spoken_email()`, `parse_phone_number()` | 1c7c744 |
| 14.04 | 14 | Multi-turn Gmail draft (To/Cc/Bcc/subject/body/signature), field edits, undo, read-back | owner test | `MessageDraft`, `update_field`, `replace_word`, `undo` | 1c7c744 |
| 14.05 | 14 | WhatsApp chat selection, group vs individual disambiguation, reply target, edit, preview | owner test | `chat_kind` + never assumes `active_chat` | 1c7c744 |
| 14.06 | 14 | Explicit picker attachments with metadata, remove, change detection invalidating review | owner test | `AttachmentRef` + pre-send SHA-256 verifier | 1c7c744 |
| 14.07 | 14 | Expiring single-use review bound to payload & account, both agents, duplicate defense | owner test | `MessageDraft.digest()` bound to `ApprovalEngine` | 1c7c744 |
| 14.08 | 14 | Approved send only with verified visible target; sent/failed/unknown/manual-send states | owner test | Crash-after-submit `unknown` + idempotency key | 1c7c744 |
| 14.09 | 14 | Capsule/Halo/Normal integration, redacted history, stop, recovery, zero private body logs | owner test | `src/messaging-panel.tsx`, body redaction test | 1c7c744 |
| 14.10 | 14 | ≥30 fake-inbox E2E scenarios (zero unauthorized/duplicate sends), Phase 14 closeout & push | owner test | 35 scenarios in `tests/test_phase14_messaging.py` (`0.004s`) | 1c7c744 |
| 15.01 | 15 | Map ChatGPT/Claude handoffs + provider registry with capabilities & availability | owner test | `backend/delegation.py`, `/delegation/providers` | 30ccbca |
| 15.02 | 15 | Literal prompt commands ("Open ChatGPT", "Type this prompt", "Ask Claude", "Use same prompt") | owner test | `DelegationManager.prepare()` (verbatim + explicit shorten) | 30ccbca |
| 15.03 | 15 | Source attachment selection from reader/crops/files with redaction & exact preview | owner test | `redact_secrets()` tested on secret excerpt | 30ccbca |
| 15.04 | 15 | Review-bound handoffs avoiding sensitive URL query strings; prepared/entered/submitted states | owner test | No `?` in destination URL, `ApprovalEngine` gate | 30ccbca |
| 15.05 | 15 | Response collection / explicit import; untrusted code/proposal boundary | owner test | `import_response()` stale-conv guard + `untrusted=True` | 30ccbca |
| 15.06 | 15 | Isolated project workspace with path/size/archive/symlink protection & diff tree | owner test | `SafeProjectWorkspace` zip-slip/symlink/1 MiB tests | 30ccbca |
| 15.07 | 15 | Approval-bound change set with per-file accept/reject, conflict detection, rollback | owner test | SHA-256 conflict + exact rollback tests | 30ccbca |
| 15.08 | 15 | Explicit test runner with visible args, cwd, minimal env, timeouts, safe cancel | owner test | `run_explicit_check()` allowlist (`python`/`node`), `shell=False` | 30ccbca |
| 15.09 | 15 | Local loopback preview, health check, cleanup, synthetic expense tracker demo | owner test | `LocalPreviewServer` + `EXPENSE_OK` CRUD check | 30ccbca |
| 15.10 | 15 | Handoff/failure/rollback suite & expense tracker evidence, Phase 15 closeout & push | owner test | `tests/test_phase15_delegation.py` | 30ccbca |
| 16.01 | 16 | Typed routine engine with preconditions, target check, approvals, postconditions, dry-run | owner test | `src/routines.ts` (`neverPersistConsent`) | e4e07ef |
| 16.02 | 16 | Google Search in Chrome & YouTube routines (2 each) | owner test | `stripPlatformSuffix()` + 4 routines tested | e4e07ef |
| 16.03 | 16 | ChatGPT & Claude routines (2 each) | owner test | 4 AI routines requiring fresh approval | e4e07ef |
| 16.04 | 16 | Gmail & WhatsApp routines (2 each) | owner test | 4 messaging routines (logged-out/approval guards) | e4e07ef |
| 16.05 | 16 | File Explorer & VS Code routines (2 each) | owner test | 4 file/editor routines (trust + unsaved guards) | e4e07ef |
| 16.06 | 16 | Google Calendar & Chess.com routines (2 each) | owner test | 4 planning/chess routines | e4e07ef |
| 16.07 | 16 | Common window/app operations with unsaved-work & ambiguous-target protection | owner test | `SafeWindowOp` typed union & guards | e4e07ef |
| 16.08 | 16 | Voice-searchable routine library + "Start my workday" / "Start my study setup" | owner test | `searchLibrary`, `setEnabled`, `toggleFavorite`, `deleteRoutine` | e4e07ef |
| 16.09 | 16 | Command coverage matrix + ≥100 natural utterances | verified | `PHASE16_UTTERANCES=130/130` | e4e07ef |
| 16.10 | 16 | Prove 2 routines × 10 apps + failures/recovery, Phase 16 closeout & push | owner test | `tests/phase16.test.mjs` (`22` routines total) | e4e07ef |
| 17.01 | 17 | Offline Game Room UI shell with voice launch, mode/difficulty select, exit | owner test | `src/game-room.tsx`, `src/reveal.tsx` (`Games` button) | 51b1e56 |
| 17.02 | 17 | Tic-tac-toe rules, exhaustive reachable tests, local AI opponent | verified | `5,478` reachable states + hard AI block test | 51b1e56 |
| 17.03 | 17 | Four-in-a-row gravity rules, forced win/block tests, bounded search AI | verified | Gravity, diagonal, forced win & block tests | 51b1e56 |
| 17.04 | 17 | Full chess rules engine (checks, pins, castling, en passant, promotion, draws) | owner test | `PERFT`: d1=20, d2=400, d3=8902, kiwi=48 | 51b1e56 |
| 17.05 | 17 | Accessible chessboard with coords, last move, check, history, flip, FEN import/export | owner test | `src/game-room.tsx` + `fromFEN`/`toFEN` validation | 51b1e56 |
| 17.06 | 17 | Off-UI-thread Worker opponents (easy/medium/hard, bounded time, seeded, cancel) | owner test | `src/games/game-worker.ts` (`reqId` cancel guard) | 51b1e56 |
| 17.07 | 17 | Both agents' spoken moves & explanations ("knight from G1 to F3", "castle kingside") | owner test | `parseSpokenChessMove` + ambiguity rejection test | 51b1e56 |
| 17.08 | 17 | Halo point-and-dwell game selection + OS shortcut isolation during matches | owner test | Keyboard/click/voice UI isolated from OS shortcuts | 51b1e56 |
| 17.09 | 17 | Pause, resume, rematch, change sides, resign review, save/load, clocks, stats delete | owner test | `localStorage` save/clocks/stats clear | 51b1e56 |
| 17.10 | 17 | Reference perft/legal-move counts, random playouts, offline verify, Phase 17 closeout & push | owner test | `tests/phase17.test.mjs` | 51b1e56 |
| 18.01 | 18 | Typed cross-app execution plans with dependencies, capability checks, evidence | owner test | `src/orchestrator.ts` (`ExecutionPlan`, `PlanStep`) | 0febac6 |
| 18.02 | 18 | Context resolver ("this", "it", "same thing", "previous answer", "that file") | owner test | `ContextResolver` tested (unique/ambiguous/missing) | 0febac6 |
| 18.03 | 18 | Per-step validation, budgets, safe read retries, independent state verification | owner test | `safeRead` retry + `verify()` → `unknown` test | 0febac6 |
| 18.04 | 18 | Opt-in local checkpoint journal with redacted progress, expiry, restart revalidation | owner test | Token strip + expiry + no duplicate external side effect | 0febac6 |
| 18.05 | 18 | Global stop, named interrupts, pause/resume/skip/takeover, stale callback drop | owner test | `generation` counter + `skipOptional` | 0febac6 |
| 18.06 | 18 | Undo for reversible local effects, conflict reporting, manual recovery path | owner test | `undoLastLocal()` refuses external undo | 0febac6 |
| 18.07 | 18 | Unified live task timeline across Normal, Halo, Capsule & Mission Control | owner test | `whatHappened`/`whatNext`/`clearHistory` redacted | 0febac6 |
| 18.08 | 18 | End-to-end coding workflow demo (note → AI handoff → diff → tests → email draft) | owner test | Tested in `tests/phase18.test.mjs` | 0febac6 |
| 18.09 | 18 | Study workflow (slide → explain → quiz → flashcard → revision) + Search→share draft | owner test | Tested in `tests/phase18.test.mjs` | 0febac6 |
| 18.10 | 18 | Fault injection suite across all consequential boundaries, Phase 18 closeout & push | owner test | `tests/phase18.test.mjs` | 0febac6 |
| 19.01 | 19 | Queue/timer/stream/process/file/connection inventory & monotonic instrumentation | owner test | `src/telemetry.ts` (`TelemetryRing`, bounded retention) | 9bb0c6a |
| 19.02 | 19 | Reproducible speech corpus measuring first-attempt accuracy & false actions separately | owner test | `CORPUS_CASES=234 FALSE_POSITIVES=0` | 9bb0c6a |
| 19.03 | 19 | Tray wake, opening, foreground, mute, long reply, stop, focus, device change (both agents) | owner test | Simulated journeys pass; real laptop mic/tray pending owner | 9bb0c6a |
| 19.04 | 19 | Cold & warm speech-end → STT → first text → first audio → completion (median & p95) | owner test | `PHASE19_SOAK` + `PHASE-12` CPU latencies recorded | 9bb0c6a |
| 19.05 | 19 | Profile & optimize local routing, STT, TTS, buffering & cancellation (before/after) | owner test | Direct deterministic paths + `/api/chat think:false` (4× faster) | 9bb0c6a |
| 19.06 | 19 | Stress Halo, camera, reader, retrieval, live vision, 3D preview + adaptive quality | owner test | 200-cycle soak, `148` Node + `120` Python + `READER` smoke | 9bb0c6a |
| 19.07 | 19 | Full privacy/capture/OCR/cloud/memory/injection/deletion security audit | owner test | HMAC tickets, DPAPI, injection sanitize, secret block, no URL leak | 9bb0c6a |
| 19.08 | 19 | Approval replay, account mismatch, IPC fuzz, offline degradation & zero simulation leaks | owner test | `ApprovalEngine` + Phase 14/15/18/19 suites | 9bb0c6a |
| 19.09 | 19 | Mixed workload soak + reproducible Windows CI workflow (`.github/workflows/ci.yml`) | owner test | `tests/phase19-reliability.test.mjs`, `.github/workflows/ci.yml` | 9bb0c6a |
| 19.10 | 19 | Measured scorecard vs docs/ROADMAP.md, honest targets & gaps, Phase 19 closeout & push | owner test | `docs/PHASE-19.md` | 9bb0c6a |
| 20.01 | 20 | Packaged Windows install layout removing checkout/OneDrive/venv assumptions | verified | `scripts/build_rc.ps1` (`rc-manifest.json` separated dirs) | b487be8 |
| 20.02 | 20 | Reproducible packaging script (Electron, assets, Python backend, OCR, fonts, licenses) | verified | `scripts/build_rc.ps1`, `THIRD-PARTY-NOTICES.md` | b487be8 |
| 20.03 | 20 | First-run setup for runtimes & optional models with checksums, disk check, offline fallback | owner test | Disk check (`574.36 GB`), `SHA256SUMS.txt`, offline fallback | b487be8 |
| 20.04 | 20 | Opt-in packaged sign-in startup, tray, single-instance, update & uninstall preserving data | owner test | Check the new executable path and tray toggle before enabling login | b487be8 |
| 20.05 | 20 | Windows portable/installer RC artifact, checksums, dependency inventory, license notices | verified | `%LOCALAPPDATA%\Jarvis\rc\jarvis-rc-0.1.0` (`65` files, unsigned) | b487be8 |
| 20.06 | 20 | Isolated clean-install/restart/offline/uninstall verification (or repeatable checklist) | owner test | Repeatable checklist in `docs/PHASE-20.md` | b487be8 |
| 20.07 | 20 | One-click isolated demo workspace (fictional contacts, inbox, slides, PDF, project, model, games) | verified | `scripts/create_demo_workspace.py` (`%TEMP%\jarvis-demo-workspace`) | b487be8 |
| 20.08 | 20 | 90-second showcase & 5-minute walkthrough scripts + synthetic demo steps and outstanding recording | owner test | `docs/DEMO-SCRIPTS.md` | b487be8 |
| 20.09 | 20 | Complete README with diagrams, commands, benchmarks, tradeoffs, licenses, talking points | owner test | `README.md`, `THIRD-PARTY-NOTICES.md` | b487be8 |
| 20.10 | 20 | Final 100-ID audit, suites, smokes, packaging, `ANTIGRAVITY-FINAL-HANDOFF.md` & push | owner test | `docs/ANTIGRAVITY-FINAL-HANDOFF.md` | b487be8 |


### Independent follow-up · 11

Fixed forbidden reader requests by using authenticated POST. Reopening identical content preserves source identity while replacing the grant. Changes to the underlying PDF invalidate access. Converted presentations now serve the rendered PDF. The reader smoke opens generated PDF and PPTX fixtures and checks that changing slides clears stale evidence. Complex slide fidelity, real scans and gesture pointing still need owner validation.


### Independent follow-up · 12

Solve, Hint and Check use a constrained formula checker for supported single problems. The targeted regression bank is development data, not a blind evaluation of Qwen. Evaluate the model separately using scripts/eval_phase12_tutor.py. The input checks now require symbol review before computing. Try different values, a wrong unit and a missing duration.

### Independent follow-up · 13

Windows now protects saved preferences with user-scoped DPAPI. An unreadable file is preserved. Blank and substring forget requests cannot delete entries. Private mode prevents persistent preference writes. Course changes invalidate results and citations reopen the matching loaded source. The SQLite index remains readable by the Windows account. Verify complex document layout, cross-document answers and moved files manually.

### Independent follow-up · 14

The visible composer validates international numbers and supports a single address each for To, Cc and Bcc. Review binds the complete message and refuses oversize text. Browser compose links can appear in history. Verify the account, fields and attachments in the browser and send manually. The simulated inbox tests do not establish login, message reading, attachment upload, group targeting or delivery. No real messages were sent.

### Independent follow-up · 15

Approved prompts replace the clipboard, open a fixed provider URL and require manual paste and submission. Clipboard history may retain a copy. Capsule now displays the reviewed fields. Workspace tests check unreviewed additions, altered content and rollback conflicts. Only trusted development fixtures can use the subprocess helper. Live account detection, provider response import in the UI, attachments and an interactive patch editor remain outstanding.

### Independent follow-up · 16

Routine cards use explicit queries, dates, folder pickers, exact prompt review or manual steps. Favorites and disabled flags persist separately from inputs and consent. Browser destinations use the default browser. Live result selection, authenticated inbox searches, calendar conflict checks and VS Code changes still need manual interaction. The fixture matrix measures routing only.

### Independent follow-up · 17

Game Room accepts spoken moves, game choice, pause, resume, shared device, difficulty and exit through the common voice controller. Computer turns block player moves. Undo restores the board and local save. Imported positions require both kings and valid counters. Test microphone accuracy, delayed opponent moves, all endings and Halo interaction on hardware. Dedicated dwell selection and full match history across restarts remain open.

### Independent follow-up · 18

Workday and study presets use the task runner and a picker. The timeline records launch acknowledgements only. Check the target windows yourself. Pause takes effect between steps. Stop cannot undo an open request already issued. Recovery preserves uncertainty and refuses automatic replay. The email, coding and revision workflows remain synthetic integration tests. No persistent journal is enabled.

### Independent follow-up · 19

The local vision test read both INPUT and OUTPUT on a synthetic diagram, answered the follow-up and passed repeat, interruption, review cancellation, listening and window restoration. Speech in this test uses injected fixtures. The latest test suite passed 154 Node and 122 Python cases plus 20/20 OCR scenes. Live accent accuracy, the 2–3 second speech target and long device soak remain unmeasured. Say clear history to remove recent step summaries. Clear timings resets the local session samples.


### Independent follow-up · 20

RC2 includes Electron, separate Python runtime setup, a checksummed manifest, a working demo launcher and real synthetic slides and PDF. The original RC1 was incomplete and should be retired. This replaces its package evidence. Clean-machine deployment, owner hardware checks, live account behavior and unfinished features in the handoff remain open. Release is on hold.
