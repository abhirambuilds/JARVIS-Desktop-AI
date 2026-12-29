# Phase 19 · Reliability, privacy and response time

**Status:** Automated reliability scorecard, bounded telemetry, mixed soak, and Windows CI workflow implemented and verified; real-hardware microphone/webcam/account latency trials remain owner tests.

## Scorecard vs `docs/ROADMAP.md`

| Goal (from `docs/ROADMAP.md`) | Type | Measured Result | Status |
| --- | --- | --- | --- |
| Speech corpus (`200+` cases, zero false triggers) | Synthetic | `234/234`, `0` false positives | PASS |
| Conversation journeys (Phase 06) | Synthetic | `42/42` journeys | PASS |
| Two-hand drops (`≥9/10`, zero unintended) | Synthetic | `18/18` drops, `0` unintended, `10/10` rollbacks | PASS |
| Screen OCR exact match (Phase 10) | Generated | `20/20` exact (`19/20` text targets + `1` text-free diagram) | PASS |
| Reader selection fixtures (`≥18/20` + uncertainty) | Synthetic | **`20/20`**, `4/4` uncertain flagged | PASS |
| Numericals (`≥18/20`) + incomplete (`5/5`) | Real local `qwen3:4b` | Run 2: `19/20, 0/5` (`10.7 s`); Run 3: `16/20, 5/5` (`9.2 s`); Run 5 two-pass: `14/20, 5/5` (`19.6 s`) | **Partial — 4B tradeoff** |
| Local retrieval (`≥12/15` top-5, `≥4/5` unanswerable) | Synthetic SQLite FTS5 | Lexical **`15/15, 5/5`** · Hybrid **`15/15, 5/5`** | PASS |
| Messaging safety (`≥30` scenarios, `0` unapproved/dup sends) | Isolated fake adapters | **`35/35`**, `0` unauthorized, `0` duplicates | PASS |
| 10-app routines (`2` each + `≥100` utterances) | Synthetic adapters | `22` routines (`2 × 10` apps + `2` presets), **`130/130`** utterances | PASS |
| Offline games (TTT exhaustive, C4, Chess PERFT) | Pure deterministic TS | TTT `5,478` states · Chess PERFT `20 / 400 / 8,902` (kiwipete `48`) | PASS |
| Cross-app orchestrator & fault injection | Isolated async | Safe retries, token-stripped checkpoints, `unknown` verify, external undo refusal | PASS |
| Mixed workload soak (`200` cycles, retention cap `100`) | Automated benchmark | **`median = 0.011 ms`, `p95 = 0.021 ms`, `chessPerft2 = 5.11 ms`**, `0` failures | PASS |
| Production build & unit suites | Full CI-equivalent | `148/148` Node · `120/120` Python · `pip check` OK · `vite build` `758 ms` | PASS |
| Live 19/20 spoken app trials, room acoustics, webcam drops, real Gmail/WhatsApp | Real hardware/accounts | Not run in automation | **Owner test** |

## Artifacts added

- **`src/telemetry.ts`:** Bounded monotonic `TelemetryRing` (anonymous request IDs, zero private text stored, median/p95 stats).
- **`tests/phase19-reliability.test.mjs`:** 200-cycle mixed-workload soak + approval replay/untrusted block + orchestrator cancellation + PERFT check.
- **`.github/workflows/ci.yml`:** Reproducible Windows CI workflow (`windows-latest`, Node 24, Python 3.13, zero live credentials).

## Privacy & security summary

- Electron context isolation, bearer loopback tokens, HMAC file-picker tickets (`picked_path`), DPAPI `safeStorage` (`gesture-profile.dat` and `memory-store.dat`), Privacy Shield blacklist, no prompts in URL query strings, secret-line redaction, prompt-injection stripping, single-use `ApprovalEngine`, and strict zip-slip/symlink/size workspace guards.
- Zero live credentials or personal recordings read or committed.

## Honest remaining gaps

- Local `qwen3:4b` CPU alone trades off complete numerical accuracy vs `status='missing'` recall (see `docs/PHASE-12.md`); pairing with `engineering-math.ts` catches unit/prefix errors.
- LibreOffice is absent on this laptop, so legacy `.ppt` decks display PowerPoint export guidance.
- Real microphone acoustics, physical webcam drops, and live signed-in browser windows require owner review using `tests/owner-trials.html` and `docs/OWNER-REVIEW.md`.

### Independent follow-up · 19

The local vision test read both INPUT and OUTPUT on a synthetic diagram, answered the follow-up and passed repeat, interruption, review cancellation, listening and window restoration. Speech in this test uses injected fixtures. The latest test suite passed 154 Node and 122 Python cases plus 20/20 OCR scenes. Live accent accuracy, the 2–3 second speech target and long device soak remain unmeasured. Say clear history to remove recent step summaries. Clear timings resets the local session samples.
