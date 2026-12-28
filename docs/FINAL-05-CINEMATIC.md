# FINAL-05 · Phase 02 & Phase 05 Cinematic Desktop Polish

## Screenshots Inspected (`tmp/`)

- `tmp/opening-earth.png`: Earth & Moon horizon, aperture HUD, subsystem pills (`AUDIO WORKLET`, `PARAKEET + WHISPER`), `LOCAL · LOOPBACK` right rail (fake `<400 MS` telemetry removed in Assignment 1), crisp `Mute opening` / `Skip opening` controls.
- `tmp/halo.png`: Deep cobalt Entity volumetric iris, clean bottom equalizer + hint spacing, subtle `ENTITY // JARVIS` / `MODE · VOICE ONLY` telemetry, zero demo models, camera OFF by default.
- `tmp/halo-cam.png`: Live mirrored video (Chromium fake video fixture in smoke), translucent `mix-blend-mode: screen` Entity overlay with radial mask, `AR CAM LIVE`, `0 HANDS`, release verified via `cameraTrack.readyState === 'ended'`.
- `tmp/guide.png` *(before & after)*: Visual inspection caught the `X` close button overlapping `"Available commands"` because `.reveal button { position: relative }` in `src/reveal.css` appeared later in the bundle than `.desk-guide > button { position: absolute }` in `src/halo.css`. Fixed with higher specificity (`.reveal .desk-guide > button[data-gesture="dismiss"]`) and verified cleanly top-right in the regenerated `tmp/guide.png`.
- `tmp/voice-waves.png` & `tmp/voice-review.png`: Live Earth voice-wave reaction, crisp `Local voice` drawer, `Performance lab` / `Study screen` quick cards, and `Mute mic` release.

## Code Changes

- `src/halo.css`: Boosted `.desk-guide > button` specificity (`top: 24px; right: 26px; left: auto; z-index: 4`) and tightened `.halo-bottom` vertical gap (`8px` → `10px`, `bottom: 20px`).
- `src/command-guide.tsx`: Added `position: relative` on `.desk-guide` and matched the pinned top-right close button selector inside the responsive `<style>` block.
- Earlier Assignment 1 fixes verified in this pass: honest `LOCAL · LOOPBACK` rail, `enable()` completion race guards in `src/reveal.tsx`, `.screen-study` Escape guard, and `pendingApproval` mouse click guard on quick-dock orbs in `src/halo.tsx`.

## Mandatory Behavior & Smoke Verification

| Check | Result |
| --- | --- |
| `REVEAL` Electron smoke (`JARVIS_REVEAL_ONLY=1`) | **PASS** — **`1,383 / 1,386` frames ≤ 33 ms (`99.8%`)** |
| `HALO` Electron smoke (`JARVIS_HALO_ONLY=1`) | **PASS** — Wake opening, Halo cam OFF on entry, `Activate cam`, hide/show preview, `Camera off` track release, guide & app list, `Normal mode` return, `377 ms` text / `404 ms` speech / `377 ms` stop interruption |
| Reduced motion & WebGL disposal | Verified by `REVEAL` smoke and CSS `prefers-reduced-motion` / `.reveal.reduced` overrides |
