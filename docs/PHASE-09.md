# Phase 09 — 3D Model Library & Print Simulator (Report)

Standalone Phase 09 module providing a local Three.js 3D part viewer, STL/OBJ import with strict validation, 3 original procedural sample parts, unit conversion, orientation controls, and a purely virtual print-job simulator. No existing files were edited, no packages were added, no git commands were run, no global builds were run, and zero hardware, networking, external assets, or automatic file access exist inside `src/phase09/`.

## Files Created

- [mesh.ts](../src/phase09/mesh.ts) — ASCII & binary STL parser (checks exact `84 + count * 50` size first to handle `"solid "`-prefixed binary headers), Wavefront OBJ parser (triangulates quads/n-gons, supports `v/vt/vn` and negative indices, ignores `mtllib`/`usemtl`), strict validation limits (`16 MiB`, `250,000` triangles, `750,000` vertices, finite coordinates, max `10,000 mm`, non-degenerate geometry, `.stl`/`.obj` extension whitelist), signed tetrahedral volume & surface area analysis, build-plate grounding (`y = 0`), unit conversion (`mm` / `cm` / `in`), and 3 original built-in procedural sample parts (`Orbital Gear Ring`, `Calibration Bracket`, `Hex Sensor Pod`).
- [simulator.ts](../src/phase09/simulator.ts) — voice command parser (`sample part`, `next part`, `rotate left`, `rotate right`, `reset model`, `preview print`, `start simulation`, `cancel print`), virtual print-job estimator (layer count, PLA mass/filament/duration estimates, `220 × 220 × 250 mm` build-volume fit check), and `PrintSimState` machine (`idle`, `preview`, `simulating`, `cancelled`, `complete`) with hard-coded invariants `isSimulated: true` and `printerConnected: false`.
- [ModelDesk.tsx](../src/phase09/ModelDesk.tsx) — named export `ModelDesk` with exact props `{ command: { text: string; id: number } | null; angle: number; scale: number; onClose: () => void }`. Uses raw `three` with local clipping-plane layer-slicing simulation, glowing build ring, wireframe preview toggle, pointer drag orbit + wheel zoom, explicit file picker/drag-and-drop import, `mm`/`cm`/`in` switcher, rotation/pitch/roll/reset controls, deduplicated `command.id` voice dispatch, `Escape` close, and full GPU disposal on part switch and unmount.
- [model-desk.css](../src/phase09/model-desk.css) — scoped `.p9-*` dark sapphire/cyan Halo Desk layout with responsive stacking and `@media (prefers-reduced-motion: reduce)` support.
- [phase09.test.mjs](../tests/phase09.test.mjs) — synthetic geometry, invalid-file, unit, command, simulation, cancellation, and static-safety test suite (`node:test` + `node:assert/strict`).

## Integration Contract for Codex

```tsx
import { ModelDesk } from './phase09/ModelDesk'

<ModelDesk
  command={latestCmd} // { text: 'preview print', id: nextId } | null
  angle={handAngleRad}
  scale={handScale}
  onClose={() => setModelDeskOpen(false)}
/>
```

- Every voice command is processed once per unique `command.id`.
- `angle` (radians) and `scale` (clamped safely to `[0.2, 4.0]`) combine with local button/drag orientation controls.
- Status badges explicitly read `SIMULATED ONLY · No printer` across idle, preview, simulating, cancelled, and complete states.

## Test Verification (Synthetic Fixtures Only)

Command run (only our own Node test, as requested):

```powershell
node --test tests/phase09.test.mjs
```

Result: **5 / 5 PASS** (`125.0695 ms`):

1. `built-in sample parts are valid, grounded, non-empty, and have positive volume` — PASS (`3.0725 ms`)
2. `parses ASCII STL, binary STL (including solid-prefixed header), and OBJ with exact dimensions` — PASS (`1.1065 ms`)
3. `rejects unsupported extensions, empty, truncated, oversized, and malformed files safely` — PASS (`0.2962 ms`)
4. `voice commands, print estimation, oversized guard, simulation playback, and cancellation` — PASS (`1.8002 ms`)
5. `phase09 modules contain no networking, hardware access, or automatic file access` — PASS (`1.8155 ms`)

## Integration notes

The library opens inside Halo Desk by voice. Oriented dimensions use a conservative bounding box. A change to orientation, scale, part or print settings clears the current simulation. Sizing, layer count and material figures are estimates.

## Original assignment notes

- Global TypeScript/Vite build (`npm run build`) and Electron/WebGL screenshot checks were intentionally not run per assignment instructions; verify `tsc --noEmit`, rendering, and disposal inside the mounted Halo Desk shell.
- Volume calculations use signed tetrahedral summation, which is exact for closed outward-wound manifolds and approximate for open/non-manifold user meshes.
- Print duration, filament length, and gram figures are rough local PLA estimates only (`1.75 mm`, `1.24 g/cm³`), not real slicer toolpaths.
- No physical printer connectivity or hardware approval flow exists in Phase 09; adding real hardware later requires separate device verification and explicit user approval per `docs/ROADMAP.md`.
