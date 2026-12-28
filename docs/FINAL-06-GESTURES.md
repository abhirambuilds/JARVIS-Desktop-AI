# FINAL-06 · Phase 07 Two-Hand Control & Workspace

## Changes Applied

1. **`src/panels.tsx` & `src/panels.css` — Optional Gesture Practice Mode**:
   - Added a **Gesture practice** toggle in the Workspace menu opening a compact corner panel that tracks attempted **Drops**, **Snapped** landings, and **Rolled back** grabs alongside active handedness (`left`/`right`) and calibrated reach multiplier.
   - Explicitly notes that gestures never approve external actions.
2. **Preserved Core Invariants**:
   - `src/workspace.ts` keeps Codex's undirected two-hand axis wrap (immune to hand-index swaps), 280 ms frame-gap rollback, locked-panel rejection, `< 26 px` close-span cancel, and `!hands[0].pinched` primary acquisition rule.
   - `src/panels.tsx` retains live snap guides (`23%`, `50%`, `77%`, midline `44%`), lost-grab reason feedback, drag-safe dock disabling (`.panel-dragging`), dual-panel tab switching when Study notes and Parts library are both open, and `GestureGate` profile integration.

## Synthetic Sequence Measurements

- `tests/gesture-sequences.test.mjs` (**55 varied sequences**):
  - **Intended single-hand drops & snaps:** `18 / 18` (`entity`, `study`, `model` across Left/Center/Right/Midline)
  - **Unintended activations:** `0 / 10` (already pinched, locked panels, empty/dock pinch, non-primary second-hand pinch)
  - **Two-hand hand-order swap max angle error:** `3.22 × 10⁻¹⁶ rad` (floating-point zero)
  - **Rollbacks on fault/cancel/lock:** `10 / 10` (frame gap > 280 ms, dropped 2nd hand, span < 26 px, lock mid-drag, explicit `cancel()`)
- Combined Phase 07 run (`tests/gesture-sequences.test.mjs`, `tests/workspace-faults.test.mjs`, `tests/workspace.test.mjs`): **9 / 9 passed** (`97.79 ms`).

## Real Webcam Validation Still Required

Synthetic tracks cannot replace live webcam testing across room lighting, background clutter, skin-tone/hand occlusion, MediaPipe frame pacing, and real camera disconnect/reconnect recovery. Use Section 2 (`H01–H10`) of `tests/owner-trials.html` on the target laptop.
