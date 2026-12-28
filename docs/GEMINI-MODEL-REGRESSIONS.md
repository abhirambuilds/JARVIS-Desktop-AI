# Phase 09 · Model Mesh & Simulator Regressions Report

> Codex fixes after this report include rejecting zero-area meshes and using rotated bounds for print fit. Open meshes can still yield approximate material estimates.

Targeted regression tests of [mesh.ts](../src/phase09/mesh.ts) and [simulator.ts](../src/phase09/simulator.ts) using tiny generated local STL/OBJ fixtures, checked against `docs/ROADMAP.md`. No application source files were edited.

## Files Created
- [model-regressions.test.mjs](../tests/model-regressions.test.mjs)
- [GEMINI-MODEL-REGRESSIONS.md](GEMINI-MODEL-REGRESSIONS.md)

## Test Result
Command: `node --test tests/model-regressions.test.mjs`

- **3 / 3 PASS**:
  - Wrong headers (`0xDEADBEEF` garbage `.stl`, `"solid fake"` without `facet`), `0`-triangle binary STL, `MAX_TRIANGLES + 1` declared binary STL with small buffer, `MAX_FILE_BYTES + 1` oversized file, and truncated ASCII STL all fail safely with descriptive errors.
  - Binary STL whose 80-byte header starts with `"solid "` still parses as `stl-binary`.
  - Valid negative OBJ indices (`f -3 -2 -1`) succeed; out-of-range negative index (`-99`) and zero index (`0`) fail safely.
  - Coincident zero-size triangle `(0,0,0)` fails safely; `10,001 mm` extreme dimension fails safety limit; off-origin shifted `0.5 mm` triangle grounds cleanly at `y = 0`.
  - Simulator cancellation freezes progress at `cancelledAtLayer`, repeated `cancelPrint()` is idempotent, `tickSimulation()` cannot advance a cancelled job, restarting begins cleanly at layer `0` and completes with `isSimulated: true, printerConnected: false`.
  - Oversized checks block `width > 220 mm`, `depth > 220 mm`, `height > 250 mm`, and scaled `120 mm × 2.0` parts in both `previewPrint()` and `startSimulation()`.

## Failures / Gaps Found (For Codex Review)
1. **Collinear zero-area triangles are currently accepted:**
   - Observed diagnostic: **`Collinear zero-area triangle ok=true surfaceArea=0 volume=0`**.
   - Fixture: `v 0 0 0`, `v 5 0 0`, `v 10 0 0`, `f 1 2 3`.
   - Root cause: `finalizeGeometry()` only rejects a mesh when `widthMm <= 0 && heightMm <= 0 && depthMm <= 0`, not when `surfaceArea === 0`.
   - Impact: low (does not crash Three.js; renders nothing/edge), though rejecting zero-area meshes (`surfaceArea <= 1e-8`) would give cleaner user feedback for broken exports.
2. **Non-manifold / open-shell volume reporting:** `finalizeGeometry()` reports `Math.abs(signedVolume6) / 6` without warning when a mesh is open or has inconsistent triangle winding, which can underestimate PLA mass/filament in `estimatePrintJob()`.
3. **No WebGL runtime check in Node:** GPU resource disposal, clipping-plane slicing rendering, and drag-and-drop import inside Electron still require an interactive or smoke browser check after Codex mounts `ModelDesk`.
