# Phase 20 · Windows release candidate and interview demo

**Status:** Unsigned portable release candidate built and checksummed **outside Git**, synthetic demo workspace verified, and showcase scripts completed. **Release publication remains held pending personal owner review.**

## Summary of implemented behavior

- **20.01 Install layout:** Separates immutable app bundle (`%LOCALAPPDATA%\Jarvis\rc\jarvis-rc-0.1.0\`), per-user state (`%APPDATA%\JARVIS`), local models/venv (`%LOCALAPPDATA%\Jarvis\phase01`), and cache (`%LOCALAPPDATA%\Jarvis\cache`). Zero checkout/OneDrive/dev-secret assumptions.
- **20.02–20.03 Reproducible RC packager (`scripts/build_rc.ps1`) & notices (`THIRD-PARTY-NOTICES.md`):** Enforces `≥2 GB` free disk check, stages `dist/`, `desktop/`, `backend/`, `local-media/`, `scripts/read_crop.ps1`, `package.json`, `THIRD-PARTY-NOTICES.md`, and `README.md`, defensively strips `__pycache__`/`.env`/`groq-key`/DBs/caches, and emits `SHA256SUMS.txt` + `rc-manifest.json`.
- **20.04 Sign-in startup, tray & uninstall:** Preserves existing opt-in `--enable-wake-at-login` tray toggle, single-instance lock, wake-from-tray Earth opening, mic mute, and quit; user data under `%APPDATA%\JARVIS` stays preserved across updates/uninstall unless explicitly deleted.
- **20.05 Portable RC artifact (outside Git):** Built locally to `C:\Users\Abhi Ram Reddy\AppData\Local\Jarvis\rc\jarvis-rc-0.1.0` (`65` files, `574.36 GB` free at build time, **`signed: false`**).
- **20.06 Clean-install verification checklist (owner / isolated VM):**
  1. Copy the portable RC folder to a clean Windows 11 account without cloning the repository.
  2. Confirm Python 3.13 + Node/Electron runtime + optional Ollama (`qwen3:4b`, `qwen3-vl:2b`) are present or fall back offline cleanly.
  3. Verify `SHA256SUMS.txt` matches every file, launch, wake from tray, run **Notes** / **Games**, test offline mode, and confirm deleting only the RC folder leaves `%APPDATA%\JARVIS` intact.
- **20.07 Isolated demo workspace (`scripts/create_demo_workspace.py`):** Generated `%TEMP%\jarvis-demo-workspace` with fictional contacts, practice inbox (including an injection payload), capacitor slide notes, sample 3D cube OBJ, synthetic expense tracker project, and clear `DEMO_MODE_README.txt` marker.
- **20.08 Showcase & walkthrough scripts (`docs/DEMO-SCRIPTS.md`):** Rehearsed 90-second showcase and 5-minute technical walkthrough.
- **20.09–20.10 README & final handoff:** Updated `README.md` phase table and produced `docs/ANTIGRAVITY-FINAL-HANDOFF.md`.

## Remaining owner-only items before release

- Personal end-to-end desktop review of Phases 05–20 (especially live microphone, webcam drops, real Gmail/WhatsApp windows, and scanned lecture PDFs).
- Code signing certificate if distributing beyond your own laptop (current RC is explicitly **unsigned**).
- Clean Windows VM install test (cannot safely uninstall your working copy from this session).
