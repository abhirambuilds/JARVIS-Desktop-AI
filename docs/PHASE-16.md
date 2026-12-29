# Phase 16 · Repeatable routines for ten daily apps

**Status:** Implemented and verified against isolated adapters and 130 natural utterances; live 10-app desktop owner checks remain separate.

## Summary of implemented behavior

- **16.01 Typed routine engine (`src/routines.ts`):** Enforces preconditions (`loggedIn`, `online`, `noUnsavedWork`, `workspaceTrusted`), dry-run previews, skip-completed steps, pause on unexpected screens, stop/cancel, platform-suffix stripping (`"electric vehicles on Google"` → `"electric vehicles"`, keeping quoted strings literal), `"same thing"` memory, and **never persists consent for external sends/prompts/events**.
- **16.02–16.06 Coverage matrix — 20 distinct routines across 10 daily apps + 2 presets (`22` total):**
  1. **Google Search:** `google-search`, `google-refine`
  2. **YouTube:** `youtube-search`, `youtube-open-result`
  3. **ChatGPT:** `chatgpt-new-prompt`, `chatgpt-followup`
  4. **Claude:** `claude-new-prompt`, `claude-followup`
  5. **Gmail:** `gmail-search-read`, `gmail-compose-reply`
  6. **WhatsApp:** `whatsapp-search-read`, `whatsapp-compose-reply`
  7. **File Explorer:** `explorer-open-folder`, `explorer-locate-file`
  8. **VS Code:** `vscode-open-workspace` (never auto-trusts), `vscode-show-changes` (protects unsaved edits)
  9. **Google Calendar:** `calendar-day-schedule`, `calendar-prepare-event` (conflict/timezone review)
  10. **Chess.com:** `chesscom-open-home`, `chesscom-open-practice` (online play stays human-controlled)
  - **Presets:** `Start my workday`, `Start my study setup`
- **16.07–16.08 Library & safe operations:** `searchLibrary()`, `setEnabled()`, `toggleFavorite()`, `deleteRoutine()`, plus allowlisted window operations (`focus`, `minimize`, `restore`, `maximize`, `close`, `scroll`, `navigate`, `find`, `switchTab`, `zoom`, `back`).
- **16.09–16.10 Verification (`tests/phase16.test.mjs`):** Exercises 130 natural utterances including polite wrappers, agent prefixes, pronouns (`same thing on YouTube`), and stops (`Jarvis, stop`, `Friday, cancel`), plus offline/logged-out/unexpected-screen/unsaved-work/untrusted-workspace/skip-completed/non-persisted-consent cases.

## Dependencies

No new npm or Python dependencies added.

### Independent follow-up · 16

Routine cards use explicit queries, dates, folder pickers, exact prompt review or manual steps. Favorites and disabled flags persist separately from inputs and consent. Browser destinations use the default browser. Live result selection, authenticated inbox searches, calendar conflict checks and VS Code changes still need manual interaction. The fixture matrix measures routing only.
