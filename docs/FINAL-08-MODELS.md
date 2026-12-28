# FINAL-08 · Phase 09 Engineering Model Desk

## Changes Applied

1. **`src/phase09/ModelDesk.tsx` — Dynamic Reset / Fit-to-View**: Updated both the `reset` voice command and **Reset / Fit** button to compute camera framing dynamically from the active part's scaled bounding extent (`Math.max(58, Math.min(480, maxDim * 2.55))`) instead of snapping to a hardcoded `118` distance.
2. **Prior Hardening Verified**:
   - Pre-read extension, empty-file, and `MAX_FILE_BYTES` (16 MiB) guards before `file.arrayBuffer()`.
   - Monotonic `importSeqRef` + `mountedRef` cancellation guards against overlapping async imports.
   - **Remove** control strictly for imported parts (never deletes built-in samples), cancelling any running simulation.
   - Closed-mesh warning next to virtual volume/mass/filament estimates.
   - Rotated world-space bounding dimensions (`mm`/`cm`/`in`), wireframe toggle, drag-over highlight, `SIMULATED ONLY · No printer` badge everywhere, `Escape` close, and complete Three.js disposal.
   - Collinear zero-area faces rejected (`no nonzero-area faces`).
   - All stale demo strings (`spin model`, `wireframe mode`, `solid mode`, `next model`, etc.) remain absent from `desk-commands.ts` (`tests/desk.test.mjs`).

## Verification Results

- `node --test tests/phase09.test.mjs tests/model-regressions.test.mjs`: **8 / 8 passed** (`148.66 ms`).
- `npm.cmd run build`: **PASS** (`627 ms`, `1,778` modules).
- `WORKSPACE` Electron smoke (`JARVIS_WORKSPACE_ONLY=1`): **PASS** — opened Model Desk by voice, ran `Print preview`, `Start simulation`, `Cancel print`, closed panels, and verified trainer + snap/lock + real crop OCR + local tutor.
- No physical printer communication or hardware control exists anywhere in `src/phase09/`.
