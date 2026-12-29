# JARVIS Interview & Showcase Demo Scripts (Phase 20.08)

Use synthetic data from `scripts/create_demo_workspace.py`. Real accounts, emails, and private screens are never used in demos.

## 90-Second Showcase

1. **0:00–0:15 — Wake & Opening:** Launch `Start JARVIS.cmd`. Let the Earth orbital reveal play briefly (or say *"Skip opening"*). Point out the two equal local agents (`JARVIS` and `FRIDAY`).
2. **0:15–0:35 — Halo Desk & Voice Safety:** Say *"Activate Halo Desk"* — Entity enters voice-only mode with **camera OFF**. Say *"Show commands"* to show discoverability, then *"Normal mode"*.
3. **0:35–0:60 — Source-Grounded Capacitor Tutor:** Click **Notes** → **Worked** tab. Show **Steady DC (`i = 0`, `V = 5 V` not zero)** → **Ramp 5→7 V / 2 ms = `10 mA`** (verified by constrained SI calculator) → **Missing `Δt`** refusing to guess!
4. **0:60–0:75 — Approval-Bound Draft:** Say *"Draft an email"*, dictate a fictional recipient (`prof.demo@example.invalid`), show the single-use review card, change one word, and say *"Cancel"* — zero sends.
5. **0:75–0:90 — Offline Chess:** Click **Games** → show the pure-TypeScript local Chess board (`knight from G1 to F3`) completely separate from `"Open Chess.com"`.

## 5-Minute Technical Walkthrough

1. **Architecture (45 s):** Electron context-isolated shell + HMAC file-picker tickets + loopback-token FastAPI service + SQLite FTS5 hybrid index + DPAPI `safeStorage` + local Ollama (`qwen3:4b`, `qwen3-vl:2b`).
2. **Retrieval vs Reasoning (60 s):** Show Phase 13 benchmark (`15/15` top-5, `5/5` unanswerable refused, prompt-injection line redacted) and explain why `qwen3:4b` alone trades off `19/20` complete vs `5/5` missing — motivating our deterministic SI checker (`engineering-math.ts`).
3. **Approval vs Execution (60 s):** Demo `ApprovalEngine` single-use tickets, SHA-256 draft+attachment binding, replay block, account mismatch invalidation, and `ManualWindowAdapter` honesty (zero Gmail API keys).
4. **AI Delegation & Rollback (45 s):** Walk through `SafeProjectWorkspace` zip-slip/symlink protection, unified diff preview, rejected patch leaving files untouched, conflict check, and loopback expense-tracker preview.
5. **Reliability & Release Candidate (60 s):** Show `docs/PHASE-19.md` scorecard (`148` Node, `120` Python, `20/20` OCR, `234/234` speech corpus, `5,478` TTT states, exact Chess PERFT `20/400/8902`), Windows CI workflow, and unsigned local RC bundle with `SHA256SUMS.txt`.
