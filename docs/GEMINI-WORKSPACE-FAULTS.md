# Phase 07 · Two-Hand Tracking Fault Report

> Codex fixed the half-turn jump and now asserts that swapping indices preserves the angle while deliberate rotation still works.

Targeted fault testing of the real workspace code ([workspace.ts](../src/workspace.ts) and [hand-control.ts](../src/hand-control.ts)) using synthetic hand tracks, checked against `docs/ROADMAP.md`. No application source files were edited.

## Files Created
- [workspace-faults.test.mjs](../tests/workspace-faults.test.mjs)
- [GEMINI-WORKSPACE-FAULTS.md](GEMINI-WORKSPACE-FAULTS.md)

## Test Result
Command: `node --test tests/workspace-faults.test.mjs`

- **5 / 5 PASS**:
  - Missing second hand mid-grab cancels transaction and rolls back `panels.model` cleanly.
  - Long frame gap (`310 ms > 280 ms`) cancels active grab and restores `panels.study`; exact `280 ms` boundary stays active.
  - Accidental pinch on entry (without prior open hand), pinch on empty space near dock (`target=null`), pinch on locked panel, and secondary-hand-only pinch (`hands[0]` open) all fail to grab.
  - Release near snap boundaries (`±0.044` snaps to `[0.23, 0.5, 0.77]` and `y=0.44`; `±0.046` stays un-snapped; locked panel refuses snap); `aim()` clamps out-of-frame coordinates; `fingertip()` hysteresis holds between `0.36` and `0.55` palm span; `project()` centers symmetrically.
  - Extremely close two-hand pinch (`< 26 px` span) cancels safely and rolls back.

## Real Faults / Gaps Found in `src/workspace.ts` (Not Patched Here)
1. **Two-hand index swap flips panel rotation by ~180°:**
   - Diagnostic output: **`PanelGrab angle after hand-index swap: 3.1416 rad (~180.0 deg)`**.
   - Root cause: `Grip` in `src/hand-control.ts` sorts pinched points by `x` (`.sort((a,b)=>a.x-b.x)` → `0.0°` drift on swap), whereas `PanelGrab` in `src/workspace.ts` uses `points[0]` / `points[1]` in raw array order. When MediaPipe swaps hand 0 and hand 1 indices mid-grab, `tilt()` jumps by `π` rad and `Math.atan2(sin(π), cos(π))` preserves the `180°` flip.
   - Suggested fix for Codex review: sort `points` by `x` inside `PanelGrab.update()` (or track persistent handedness/nearest-centroid pairing) so crossing hands never invert panel angle.
2. **Primary-hand index dependency on grab start:** `PanelGrab.update()` checks `!hands[0].pinched` on acquisition, so pinching with the second detected hand while the first hand is resting open cannot start a grab even if the second hand is over the target panel.
3. **No snap hysteresis or visual guide state:** threshold is a hard `< 0.045` cutoff; users near `0.044` vs `0.046` get discrete jumps unless previewed visually.

## Failures Requiring a Real Laptop Webcam Trial
Synthetic coordinates cannot reproduce real-world MediaPipe tracking artifacts. Test these on the actual laptop camera:
- **Hand-ID swaps when wrists cross or overlap** during two-hand scale/rotate (triggers the 180° flip above in real use).
- **Brief occlusion / motion blur** in dim or backlit rooms (tests whether real frame gaps frequently exceed `280 ms` and cause frustrating rollback drops).
- **Pinch-threshold flicker** at steep camera angles where palm span `dist(5, 17)` foreshortens (tests whether `0.36 / 0.55` hysteresis drops grabs prematurely or latches falsely).
- **Reach ergonomics with `aim()`** across the full width of the monitor while seated naturally (checks whether `1.8×` reach causes jitter near the screen edges or dock).
- **CPU/GPU frame drops** while running Halo Entity shader + MediaPipe + voice worklet simultaneously (verifies `lastAt` gap cancellation feels reliable rather than overly sensitive).
