# Phase 08 — Personal Gesture Training (Report)

Standalone Phase 08 module implementing consent-gated personal hand-gesture training, held-out session evaluation, a deterministic rules baseline, a local learned classifier, strict promotion gating, and debounced safe rejection. No existing files were edited, no packages were added, no git commands were run, and no camera acquisition or app commands exist inside `src/phase08/`.

## Files Created

- [features.ts](../src/phase08/features.ts) — Landmark validation (`isValidHand`, `pickPrimaryHand`), `countByLabel`, and 30-dimensional translation- and scale-invariant biomechanical feature extraction (`extractFeatures`). Discards absolute screen coordinates and raw landmark objects immediately.
- [classifier.ts](../src/phase08/classifier.ts) — Rules baseline (`classifyRules`, `classifyRulesFromFeatures`), class-balanced L2-regularized multinomial logistic regression (`trainSoftmaxClassifier`, `predictSoftmax` with confidence & margin safe rejection), `GestureGate` (hold duration, min frame count, cooldown, neutral release latch, dropout gap reset, non-monotonic timestamp guard), `evaluatePredictor`, `shouldPromoteLearned`, and leave-one-session-out `trainAndEvaluate`.
- [storage.ts](../src/phase08/storage.ts) — Consent-gated local persistence (`jarvis.phase08.v1`) storing only rounded 30-float feature vectors, labels, minimal session metadata, trained weights, and evaluation metrics. Refuses session creation, sample appending, and persistence when consent is not granted; strips unexpected fields on load/save; invalidates stale models/evaluations on delete; wipes storage and revokes consent on `clearAllPhase08Data`.
- [Trainer.tsx](../src/phase08/Trainer.tsx) — Named export `Trainer` with exact props `{ subscribe, onGesture, onClose }`. Includes explicit consent card, live prediction/confidence/hold/latency readout, `tools` / `pause` / `no-action` label selector, multi-session creation with lighting/seating note, rate-limited recording (~95 ms interval, max 600 samples/session, live triggers paused during recording), per-session delete + delete-all wipe, holdout selector, side-by-side comparison table, and `Escape` close handling.
- [trainer.css](../src/phase08/trainer.css) — Compact glassmorphic dark sapphire/cyan Halo Desk panel scoped under `.p8-*` classes with `@media (prefers-reduced-motion: reduce)` support.
- [phase08.test.mjs](../tests/phase08.test.mjs) — Deterministic synthetic fixture test suite (`node:test` + `node:assert/strict`).

## Architecture & Integration Contract for Codex

Mount `Trainer` inside Halo Desk with the host shell's existing MediaPipe `HandLandmarker` output:

```tsx
import { Trainer } from './phase08/Trainer'

<Trainer
  subscribe={fn => {
    listeners.add(fn)
    return () => { listeners.delete(fn) }
  }}
  onGesture={action => {
    if (action === 'tools') openToolWheel()
    if (action === 'pause') pauseSpeech()
  }}
  onClose={() => setTrainerOpen(false)}
/>
```

- `hands`: raw normalized MediaPipe landmarks (`{ x: number; y: number; z: number }[][]`).
- `now`: monotonic milliseconds (e.g. `performance.now()`).
- `onGesture`: emits `'tools' | 'pause'` only after `GestureGate` debounce, confidence (`>= 0.68`), margin (`>= 0.20`), cooldown (`1200 ms`), and neutral release (`2` frames) pass, and never while recording or before consent.

## Classifier & Promotion Rules

- **Feature vector (30 floats, version 1):** normalized tip-to-wrist distances (5), tip-to-MCP/CMC distances (5), tip/PIP extension ratios (5), pairwise fingertip spreads (5), PIP joint curl cosines (4), thumb abduction (1), and clamped palm-relative tip z-depths (5).
- **Rules baseline:** `pause` = open palm; `tools` = V/peace sign; otherwise `no-action`. Both `classifyRules` (raw landmarks) and `classifyRulesFromFeatures` (stored features) share identical thresholds so held-out evaluation requires zero raw landmark storage.
- **Local learned model:** z-score standardization fit strictly on training sessions only (zero holdout leakage), class-balanced sample weights, deterministic L2-regularized softmax gradient descent (280 epochs, cosine learning-rate decay).
- **Strict promotion gate (`shouldPromoteLearned`):** learned predictions are used **only** if `learned.falseTriggers <= rules.falseTriggers`, `learned.falseTriggersPerMinute <= rules.falseTriggersPerMinute`, **and** learned strictly beats rules on overall accuracy (or ties overall accuracy with more correct `tools`/`pause` predictions). Otherwise the panel stays on `rules` and explains why.

## Test Verification (Synthetic Fixtures Only)

Command run (only our own Node test, as requested):

```powershell
node --test tests/phase08.test.mjs
```

Result: **7 / 7 PASS** (`269.5384 ms`):

1. `feature extraction validates hands and stays translation- and scale-invariant` — PASS (`2.1992 ms`)
2. `rules baseline agrees between raw landmarks and extracted features` — PASS (`1.0849 ms`)
3. `consent gates storage, raw coordinates are stripped, and delete clears stale models` — PASS (`9.2055 ms`)
4. `learned classifier beats rules on personalized gesture in a held-out session without extra false triggers` — PASS (`51.2343 ms`)
5. `promotion gate rejects learned models that add false triggers or fail to beat rules` — PASS (`1.015 ms`)
6. `GestureGate debounces spikes, enforces cooldown + release latch, handles dropouts, and rejects low confidence` — PASS (`0.9386 ms`)
7. `phase08 modules contain no camera acquisition, network calls, or app commands` — PASS (`3.0311 ms`)

> **Important honesty note:** No real user webcam recordings or next-day trials were performed here. All evaluation tests used deterministic synthetic 21-point landmark fixtures (a custom L-shape `tools` pose across 3 shifted/scaled noisy sessions vs open-palm `pause` and fist/point/relaxed `no-action`). Real-user accuracy, false triggers per minute, and lighting/seating robustness must be measured after Codex mounts `Trainer` in Halo Desk.

## Integration notes

Halo Desk supplies frames after camera activation. Consent and extracted features persist in the local Electron profile using Windows-backed encryption. No video or images are saved. The panel can be opened with the camera off to review or delete data.

## Original assignment notes

- Global TypeScript/Vite build (`npm run build`) was intentionally not run per assignment instructions; verify `tsc --noEmit` and mounting/CSS layering once Codex integrates `Trainer`.
- `src/phase08/Trainer.tsx` renders React DOM only and was not visually screenshot-tested inside Electron/Halo Desk (since the host shell owns the camera stream and mount point).
- Because `features.ts` stores geometry ratios only, left/right handedness mirroring and extreme out-of-plane wrist rotation are not separately modeled beyond z-depth ratios; evaluate across real seating angles and lighting before trusting a learned model.
- `GestureGate` emits `'tools'` or `'pause'` strictly inside the mounted `Trainer` instance; ensure the host shell keeps any duplicate built-in open-palm pause handler coordinated so a single pose does not trigger twice.
